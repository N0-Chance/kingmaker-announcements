import { MODULE_ID, STYLES } from "./styles.js";
import { MAX_LENGTH, fill } from "./announcement.js";

/**
 * A preset is { id, label, above, text, below, sound, soundFile, insist }, where {name} in a line marks where the name goes.
 * `insist` is whether players who turned their sound down should still hear it (see loudness.js).
 * `sound` is a sound ID, "custom" for the file in `soundFile`, or "standard" for its type's default sound.
 * The GM's own are kept in one hidden world setting, as a list for each announcement type.
 */
const KEY = "presets";
export const MAX_LABEL = 80;

export function registerPresets(onChange) {
  game.settings.register(MODULE_ID, KEY, { scope: "world", config: false, type: Object, default: {}, onChange });
}

/** What a preset is called when nobody has named it: its main text, or every line if that says too little. */
export function labelFor({ above, text, below }, { full = text.trim() === "{name}" } = {}) {
  const lines = full ? [above, text, below] : [text];
  return lines.filter(Boolean).map(line => fill(line, "…").trim()).join(" / ").slice(0, MAX_LABEL);
}

const isSame = (a, b) => a.toLowerCase() === b.toLowerCase();
const complete = preset => ({ above: "", below: "", sound: "standard", soundFile: "", insist: false, ...preset });

/** The GM's own, including those that stand in for a ready-made one. Older ones may lack the newer fields. */
export const savedPresets = style => (game.settings.get(MODULE_ID, KEY)?.[style] ?? []).map(complete);

/**
 * The presets of a type as the GM sees them. One of their own with the name of a ready-made one takes its place,
 * marked with `isStandIn`, until it is deleted.
 */
export function presetsFor(style) {
  const saved = savedPresets(style).map(preset => ({ ...preset, isSaved: true }));
  const readyMade = STYLES[style].presets.map((preset, i) => {
    const original = complete({ id: `ready-made-${i}`, label: labelFor(preset), ...preset });
    const standIn = saved.find(own => isSame(own.label, original.label));
    return standIn ? Object.assign(standIn, { isStandIn: true }) : original;
  });
  return { readyMade, mine: saved.filter(preset => !preset.isStandIn) };
}

const store = (style, list) => game.settings.set(MODULE_ID, KEY, { ...game.settings.get(MODULE_ID, KEY), [style]: list });

/** Save a preset, replacing any of the same name and type. */
export async function savePreset(style, { label, above, text, below, sound, soundFile, insist }) {
  const list = savedPresets(style);
  const same = list.find(preset => isSame(preset.label, label));
  const line = value => value.trim().slice(0, MAX_LENGTH);
  const preset = { id: same?.id ?? foundry.utils.randomID(), label, above: line(above), text: line(text), below: line(below), sound, soundFile, insist };
  await store(style, same ? list.map(old => (old === same ? preset : old)) : [...list, preset]);
  return preset;
}

export async function deletePreset(style, id) {
  await store(style, savedPresets(style).filter(preset => preset.id !== id));
}
