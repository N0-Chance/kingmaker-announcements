import { STYLES } from "./styles.js";

export const MAX_LENGTH = 200;
const NAME = "{name}";

/** Put a name into a preset's text. */
export function fill(template, name) {
  return (template ?? "").replaceAll(NAME, () => name.trim());
}

/**
 * The name someone typed into a preset's text: "Oleg defeated" against "{name} defeated" gives "Oleg".
 * @returns {string | null} empty if the name isn't filled in yet, null if the text is no longer that preset's
 */
export function nameIn(template, text) {
  const at = template.indexOf(NAME);
  if (at < 0) return null;
  const before = template.slice(0, at), after = template.slice(at + NAME.length);
  if (text.length < before.length + after.length || !text.startsWith(before) || !text.endsWith(after)) return null;
  return text.slice(before.length, text.length - after.length).trim();
}

/** Turn a line as typed into a preset's line, with {name} in place of the name, or in the gap left for one. */
export function toTemplate(text, currentTemplate, name) {
  if (nameIn(currentTemplate, text) === name) return currentTemplate;
  const trimmed = text.trim();
  if (name) return trimmed.replaceAll(name, () => NAME);
  if (!trimmed || trimmed.includes(NAME)) return trimmed;
  if (/^\s/.test(text)) return `${NAME} ${trimmed}`;
  if (/\s$/.test(text) && currentTemplate.endsWith(NAME)) return `${trimmed} ${NAME}`;
  return trimmed;
}

export const usesName = text => text.includes(NAME);

const tidy = value => (typeof value === "string" ? value.replace(/\s+/g, " ").trim().slice(0, MAX_LENGTH) : "");

/**
 * Reduce anything, including data from another browser, to a valid announcement: a known style, plain strings of
 * sensible length, and only the lines that style has.
 * @returns {{style: string, text: string, above: string, below: string} | null} null if there is nothing to show
 */
export function clean(data) {
  if (!data || !Object.hasOwn(STYLES, data.style)) return null;
  const style = STYLES[data.style];
  const text = tidy(data.text);
  if (!text) return null;
  return { style: data.style, text, above: style.above ? tidy(data.above) : "", below: style.below ? tidy(data.below) : "" };
}

/** The GM's own file if they chose one, then a borrowed sound if its module is active, then the module's own. */
export function pickSound(styleId, custom, isModuleActive) {
  const { sound, borrowed } = STYLES[styleId];
  if (custom) return custom;
  if (borrowed && isModuleActive(borrowed.module)) return borrowed.src;
  return sound;
}
