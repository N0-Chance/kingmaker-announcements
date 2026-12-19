import { MODULE_ID, STYLES } from "./styles.js";
import { minimumFor, playWithMinimum } from "./loudness.js";
import { savedPresets } from "./presets.js";

const OWN = `modules/${MODULE_ID}/sounds`;
const RPG_NUMBERS = "pf2e-rpg-numbers";

/**
 * Every sound the GM can choose, by group and in menu order. Names are in lang/en.json.
 * `module` marks one that belongs to another module, so it is only offered while that module is active.
 * Worlds remember these IDs: never rename or remove one.
 */
const GROUPS = {
  triumph: ["victory", "war-horns", "war-drums", "homecoming"],
  warm: ["warm-note", "rising-strings", "lute", "hearth", "salute"],
  dread: ["dire", "place-2", "place", "doom-horn", "stone-door", "dread", "cold-wind"],
  uneasy: ["remember", "remember-2", "low-string", "knocks", "whispers"],
  rpg: ["rpg-victory", "rpg-death"]
};
const BORROWED = {
  "rpg-victory": { module: RPG_NUMBERS, src: `modules/${RPG_NUMBERS}/resources/sounds/eldenRingVictoryReverb.ogg` },
  "rpg-death": { module: RPG_NUMBERS, src: `modules/${RPG_NUMBERS}/resources/sounds/eldenRingDeath.ogg` }
};
export const STANDARD = "standard";
export const CUSTOM = "custom";

const setting = key => game.settings.get(MODULE_ID, key);
const isKnown = id => Object.values(GROUPS).some(ids => ids.includes(id));
const isAvailable = id => isKnown(id) && (!BORROWED[id] || game.modules.get(BORROWED[id].module)?.active === true);
export const isChoosable = choice => choice === STANDARD || choice === CUSTOM || isAvailable(choice);
const srcOf = id => BORROWED[id]?.src ?? `${OWN}/${id}.ogg`;

/** The choosable sounds, as { group: [id, ...] }. */
export function availableSounds() {
  return Object.fromEntries(Object.entries(GROUPS).map(([group, ids]) => [group, ids.filter(isAvailable)]).filter(([, ids]) => ids.length));
}

/** The sound a type uses until the GM chooses another: the first in its list that is available. */
export const standardSound = style => STYLES[style].sounds.find(isAvailable);

/** The file to play for a choice. Anything that can't be used any more falls back to the standard sound. */
export function soundFile(style, choice, customFile) {
  if (choice === CUSTOM && customFile) return customFile;
  return srcOf(isAvailable(choice) ? choice : standardSound(style));
}

export const soundSettings = style => ({ choice: setting(`${style}Choice`), file: setting(`${style}Sound`), volume: setting(`${style}Volume`) });

/** The file a type plays by default: what the GM set for it, or else its standard sound. */
export function defaultFile(style) {
  const { choice, file } = soundSettings(style);
  return soundFile(style, choice, file);
}

/** The name of a type's default sound, as a sound ID or CUSTOM. */
export function defaultSound(style) {
  const { choice, file } = soundSettings(style);
  if (choice === CUSTOM && file) return CUSTOM;
  return isAvailable(choice) ? choice : standardSound(style);
}

/** The file an announcement plays: its own sound if it has a usable one, or else its type's default. */
export function announcementFile({ style, sound, soundFile: file }) {
  if (sound === CUSTOM && file) return file;
  return isAvailable(sound) ? srcOf(sound) : defaultFile(style);
}

export function preloadSound(src) {
  foundry.audio.AudioHelper.preloadSound(src).catch(err => console.warn(`${MODULE_ID} | could not load ${src}`, err));
}

/** Fetch every sound in use ahead of time, including those of saved presets, so none of them starts late. */
export function preloadSounds() {
  const presets = Object.keys(STYLES).flatMap(style => savedPresets(style).map(preset => announcementFile({ style, ...preset })));
  for (const src of new Set([...Object.keys(STYLES).map(defaultFile), ...presets])) preloadSound(src);
}

/** @returns {Promise<Sound> | undefined} */
function playFile(src, volume, insist) {
  // Browsers hold sound back until the page is first clicked. Playing it then would be long after the moment.
  if (!volume || game.audio.locked) return;
  const minimum = minimumFor(insist);
  if (minimum) return playWithMinimum(src, volume / 100, minimum);
  return foundry.audio.AudioHelper.play({ src, volume: volume / 100, channel: "interface" }, false);
}

export function playSound(announcement) {
  return Promise.resolve(playFile(announcementFile(announcement), soundSettings(announcement.style).volume, announcement.insist))
    .catch(err => console.error(`${MODULE_ID} | could not play a sound`, err));
}

let trying = null; // a promise of the sound being tried out

export async function stopTrying() {
  const sound = trying;
  trying = null;
  (await sound)?.stop();
}

/** Play a sound to this GM only, cutting off the last one tried. */
export function tryOut({ src, volume, insist = false }) {
  stopTrying();
  trying = Promise.resolve(playFile(src, volume, insist)).catch(() => { ui.notifications.warn(game.i18n.localize("KMA.Sounds.CantPlay")); });
}

/** All of these are changed in the sound window (sound-window.js), opened from the announcement window, not in Foundry's settings. */
export function registerSoundSettings() {
  const hidden = { scope: "world", config: false };
  for (const [id, style] of Object.entries(STYLES)) {
    game.settings.register(MODULE_ID, `${id}Choice`, { ...hidden, type: String, default: STANDARD, onChange: preloadSounds });
    game.settings.register(MODULE_ID, `${id}Sound`, { ...hidden, type: String, default: "", onChange: preloadSounds }); // the GM's own file
    game.settings.register(MODULE_ID, `${id}Volume`, { ...hidden, type: Number, default: style.volume });
  }
  game.settings.register(MODULE_ID, "useRpgNumbers", { ...hidden, type: Boolean, default: true }); // up to 0.3.0
  game.settings.register(MODULE_ID, "soundsMigrated", { ...hidden, type: Boolean, default: false });
}

/** Up to 0.3.0 a sound was picked by typing its path, and a checkbox turned off RPG Numbers' sounds. Carry those over. */
export async function migrateSoundSettings() {
  if (game.users.activeGM?.id !== game.user.id || setting("soundsMigrated")) return;
  const set = (key, value) => game.settings.set(MODULE_ID, key, value);
  for (const style of Object.keys(STYLES)) {
    const file = setting(`${style}Sound`).trim();
    const known = Object.values(GROUPS).flat().find(id => srcOf(id) === file);
    if (file) await set(`${style}Choice`, known ?? CUSTOM);
    if (known) await set(`${style}Sound`, "");
  }
  if (!setting("useRpgNumbers") && setting("direChoice") === STANDARD) await set("direChoice", "dire");
  await set("soundsMigrated", true);
}
