import { MODULE_ID, STYLES } from "./styles.js";
import { MAX_LENGTH, fill } from "./announcement.js";

/**
 * A preset is { id, label, above, text, below }, where {name} in a line marks where the name goes.
 * The GM's own are kept in one hidden world setting, as a list for each announcement type.
 */
const KEY = "presets";
export const MAX_LABEL = 80;

export function registerPresets() {
  game.settings.register(MODULE_ID, KEY, { scope: "world", config: false, type: Object, default: {} });
}

/** What a preset is called when nobody has named it: its main text, or every line if the main text is only a name. */
export function labelFor({ above, text, below }) {
  const lines = text.trim() === "{name}" ? [above, text, below] : [text];
  return lines.filter(Boolean).map(line => fill(line, "…").trim()).join(" / ").slice(0, MAX_LABEL);
}

export function readyMadePresets(style) {
  return STYLES[style].presets.map((preset, i) => ({ id: `ready-made-${i}`, label: labelFor(preset), above: "", below: "", ...preset }));
}

export const savedPresets = style => game.settings.get(MODULE_ID, KEY)?.[style] ?? [];

const store = (style, list) => game.settings.set(MODULE_ID, KEY, { ...game.settings.get(MODULE_ID, KEY), [style]: list });

/** Save a preset, replacing any of the same name and type. */
export async function savePreset(style, { label, above, text, below }) {
  const list = savedPresets(style);
  const same = list.find(preset => preset.label.toLowerCase() === label.toLowerCase());
  const line = value => value.trim().slice(0, MAX_LENGTH);
  const preset = { id: same?.id ?? foundry.utils.randomID(), label, above: line(above), text: line(text), below: line(below) };
  await store(style, same ? list.map(old => (old === same ? preset : old)) : [...list, preset]);
  return preset;
}

export async function deletePreset(style, id) {
  await store(style, savedPresets(style).filter(preset => preset.id !== id));
}
