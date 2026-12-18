import { STYLES } from "./styles.js";

export const MAX_LENGTH = 200;
const BLANK = "___";

/** Put the name into a wording. With no name yet, a blank shows where it will go. */
export function fill(template, name) {
  return (template ?? "").replaceAll("{name}", () => name.trim() || BLANK);
}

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
