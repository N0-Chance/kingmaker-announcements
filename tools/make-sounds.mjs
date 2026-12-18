// Generates the module's own sounds from scratch, so there is nothing to license.
// Run with: node tools/make-sounds.mjs [chime|discovery|victory|dire ...]    (needs ffmpeg)
import { execFileSync, spawnSync } from "node:child_process";
import { writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

const RATE = 44100;
const TAU = Math.PI * 2;

// repeatable randomness, so the same code always makes the same sound
let seed = 1;
const random = () => (seed = (seed * 48271) % 2147483647) / 2147483647;

const canvas = seconds => [0, 1].map(() => new Float32Array(Math.ceil(seconds * RATE)));
const smooth = x => { const c = Math.min(1, Math.max(0, x)); return c * c * (3 - 2 * c); };

/** A struck sound: each partial is [frequency ratio, loudness, seconds to die away, seconds to bloom]. */
function strike(out, { at = 0, freq, gain, partials }) {
  for (const channel of out) {
    for (const [ratio, level, decay, bloom = 0.004] of partials) {
      const f = freq * ratio * (1 + (random() - 0.5) * 0.004), phase = random() * TAU;
      for (let i = Math.floor(at * RATE); i < channel.length; i++) {
        const t = i / RATE - at;
        channel[i] += gain * level * Math.exp(-t / decay) * smooth(t / bloom) * Math.sin(TAU * f * t + phase);
      }
    }
  }
}

/** Choir-like voices: several slightly out-of-tune singers on an open vowel. `glide` bends the pitch over time. */
function voices(out, { notes, gain, attack, hold, release, brightness = 1, singers = 4, glide = 0 }) {
  const vowel = f => Math.exp(-(((f - 620) / 380) ** 2)) + 0.5 * brightness * Math.exp(-(((f - 1100) / 420) ** 2)) + 0.12 * brightness * Math.exp(-(((f - 2600) / 700) ** 2)) + 0.12;
  for (const channel of out) {
    for (const note of notes) {
      for (let s = 0; s < singers; s++) {
        const f = note * 2 ** ((random() - 0.5) * 22 / 1200), rate = 4.4 + random() * 1.4, start = random() * TAU;
        const harmonics = [];
        for (let h = 1; h <= 12 && f * h < 4500; h++) harmonics.push([h, vowel(f * h) / h ** 0.7]);
        let phase = random() * TAU;
        for (let i = 0; i < channel.length; i++) {
          const t = i / RATE;
          const level = smooth(t / attack) * (1 - smooth((t - attack - hold) / release));
          phase += TAU * f * (1 + 0.0035 * Math.sin(TAU * rate * t + start)) * 2 ** (glide * t / 12) / RATE;
          if (level <= 0) continue;
          let sum = 0;
          for (const [h, a] of harmonics) sum += a * Math.sin(phase * h);
          channel[i] += gain * level * sum / (notes.length * singers);
        }
      }
    }
  }
}

/** Filtered noise, for the thud of an impact or a low rumble. */
function noise(out, { gain, cutoff, attack, decay }) {
  const k = 1 - Math.exp(-TAU * cutoff / RATE);
  for (const channel of out) {
    let a = 0, b = 0;
    for (let i = 0; i < channel.length; i++) {
      a += k * ((random() * 2 - 1) - a); b += k * (a - b);
      const t = i / RATE;
      channel[i] += gain * b * smooth(t / attack) * Math.exp(-t / decay);
    }
  }
}

/** A large hall (the classic comb and all-pass reverb). */
function hall(out, { mix, room }) {
  out.forEach((channel, side) => {
    const wet = new Float32Array(channel.length);
    for (const size of [1116, 1188, 1277, 1356, 1422, 1491, 1557, 1617]) {
      const buffer = new Float32Array(Math.round(size * 1.6) + side * 37);
      let at = 0, low = 0;
      for (let i = 0; i < channel.length; i++) {
        const y = buffer[at]; low = y * 0.65 + low * 0.35;
        buffer[at] = channel[i] + low * room; at = (at + 1) % buffer.length;
        wet[i] += y / 8;
      }
    }
    for (const size of [556, 441, 341, 225]) {
      const buffer = new Float32Array(size + side * 23);
      let at = 0;
      for (let i = 0; i < wet.length; i++) {
        const y = buffer[at]; buffer[at] = wet[i] + y * 0.5; wet[i] = y - wet[i]; at = (at + 1) % buffer.length;
      }
    }
    for (let i = 0; i < channel.length; i++) channel[i] = channel[i] * (1 - mix) + wet[i] * mix;
  });
}

const BELL = [[1, 1, 0.9], [2, 0.35, 0.5], [2.76, 0.16, 0.3], [5.4, 0.05, 0.12]];
const GONG = [[1, 1, 2.6], [1.52, 0.7, 2.2, 0.03], [2.02, 0.6, 1.9, 0.06], [2.47, 0.42, 1.6, 0.1], [3.03, 0.34, 1.4, 0.16], [3.74, 0.24, 1.1, 0.22], [4.61, 0.16, 0.9, 0.3], [5.93, 0.09, 0.7, 0.35]];

// loudness is in LUFS; victory and dire match the RPG Numbers sounds they stand in for
const SOUNDS = {
  chime: { seconds: 2.6, loudness: -23, make(out) {
    strike(out, { at: 0.02, freq: 659.26, gain: 0.5, partials: BELL });
    strike(out, { at: 0.17, freq: 987.77, gain: 0.42, partials: BELL });
    voices(out, { notes: [329.63], gain: 0.1, attack: 0.3, hold: 0.2, release: 1.2 });
    hall(out, { mix: 0.35, room: 0.8 });
  } },
  discovery: { seconds: 5.6, loudness: -23, make(out) {
    voices(out, { notes: [146.83, 220, 293.66, 369.99, 440], gain: 0.8, attack: 1.5, hold: 0.9, release: 2.4 });
    strike(out, { at: 1.1, freq: 1174.66, gain: 0.05, partials: BELL });
    strike(out, { at: 1.45, freq: 1760, gain: 0.035, partials: BELL });
    hall(out, { mix: 0.5, room: 0.86 });
  } },
  victory: { seconds: 6.8, loudness: -26, make(out) {
    strike(out, { freq: 73.42, gain: 0.4, partials: GONG });
    noise(out, { gain: 1.6, cutoff: 150, attack: 0.004, decay: 0.16 });
    voices(out, { notes: [146.83, 220, 293.66, 329.63, 440], gain: 0.85, attack: 0.9, hold: 2, release: 3 });
    hall(out, { mix: 0.45, room: 0.87 });
  } },
  dire: { seconds: 7.4, loudness: -20, make(out) {
    strike(out, { freq: 49, gain: 0.75, partials: GONG });
    noise(out, { gain: 3.4, cutoff: 110, attack: 0.004, decay: 0.28 });
    noise(out, { gain: 0.5, cutoff: 90, attack: 1.5, decay: 2.5 });
    voices(out, { notes: [73.42, 77.78, 110, 155.56], gain: 0.75, attack: 0.6, hold: 1.8, release: 4, brightness: 0.35, glide: -0.18 });
    hall(out, { mix: 0.45, room: 0.88 });
  } }
};

const measure = file => Number(/I:\s+(-?[\d.]+) LUFS/.exec(spawnSync("ffmpeg", ["-hide_banner", "-i", file, "-af", "ebur128", "-f", "null", "-"]).stderr.toString().split("Summary").pop())[1]);

for (const name of process.argv.length > 2 ? process.argv.slice(2) : Object.keys(SOUNDS)) {
  const { seconds, loudness, make } = SOUNDS[name];
  seed = 20261218;
  const out = canvas(seconds);
  make(out);

  const peak = out.reduce((top, channel) => channel.reduce((m, v) => Math.max(m, Math.abs(v)), top), 0);
  const raw = Buffer.alloc(out[0].length * 8);
  for (let i = 0; i < out[0].length; i++) {
    const fade = smooth((seconds - i / RATE) / 0.5); // end in true silence
    out.forEach((channel, side) => raw.writeFloatLE(channel[i] / peak * 0.5 * fade, i * 8 + side * 4));
  }
  const rawFile = path.join(tmpdir(), `kma-${name}.f32`), wavFile = path.join(tmpdir(), `kma-${name}.wav`);
  writeFileSync(rawFile, raw);
  execFileSync("ffmpeg", ["-y", "-v", "error", "-f", "f32le", "-ar", RATE, "-ac", 2, "-i", rawFile, "-c:a", "pcm_f32le", wavFile]);
  const target = path.join(import.meta.dirname, "..", "sounds", `${name}.ogg`);
  execFileSync("ffmpeg", ["-y", "-v", "error", "-i", wavFile, "-af", `volume=${(loudness - measure(wavFile)).toFixed(2)}dB,alimiter=limit=0.8:level=false`, "-c:a", "libvorbis", "-q:a", 5, "-ar", RATE, target]);
  rmSync(rawFile); rmSync(wavFile);
  console.log(`${name}: ${measure(target)} LUFS`);
}
