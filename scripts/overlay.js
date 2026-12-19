import { STYLES, lookOf } from "./styles.js";

const FONT = "Cinzel";
const FONT_TIMEOUT_MS = 1500;
const MIN_FONT_PX = 18;
const ONE_LINE_MIN = 0.65; // how far text may shrink, as a share of full size, to stay on one line

let queue = Promise.resolve();

/** Show an announcement on this browser, after any that are already waiting. Resolves once it has left the screen. */
export function enqueue(announcement, options) {
  queue = queue
    .then(() => play(announcement, options))
    .catch(err => console.error("kingmaker-announcements |", err));
  return queue;
}

/** Plain fades for anyone who has asked Foundry, or their system, for less motion. */
export function prefersCalm() {
  return game.settings.get("core", "photosensitiveMode") === true
    || window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function line(className, text) {
  const node = document.createElement("div");
  node.className = className;
  node.textContent = text;
  node.dataset.text = text; // the stylesheet draws the glow from a second copy of the text
  return node;
}

function build({ style, text, above, below }, seconds) {
  const root = document.createElement("div");
  root.className = `kma kma-${lookOf(style)}`;
  root.classList.toggle("kma-calm", prefersCalm());
  root.setAttribute("role", "status");
  root.style.setProperty("--kma-duration", `${seconds}s`);

  const band = document.createElement("div");
  band.className = "kma-band";
  const content = document.createElement("div");
  content.className = "kma-content";
  // Lines left empty are never added, so they take up no room
  if (above) content.append(line("kma-line kma-above", above));
  content.append(line("kma-text", text));
  if (below) content.append(line("kma-line kma-below", below));

  root.append(band, content);
  return root;
}

/**
 * Size the main text to its room. One line looks best, so shrink a little to get it; text too long for that
 * wraps instead, then shrinks until it is within the lines its style allows (--kma-max-lines).
 */
function fit(root) {
  const text = root.querySelector(".kma-text");
  const css = getComputedStyle(text);
  const maxLines = Number(css.getPropertyValue("--kma-max-lines")) || 2;
  const full = parseFloat(css.fontSize);
  const lineHeight = parseFloat(css.lineHeight) / full;
  const shrinkTo = (smallest, lines) => {
    for (let size = full; ; size = Math.max(smallest, size * 0.95)) {
      text.style.fontSize = `${size}px`;
      const fits = text.offsetHeight <= size * lineHeight * lines + 2 && text.scrollWidth <= text.clientWidth + 1;
      if (fits || size <= smallest) return fits;
    }
  };
  if (!shrinkTo(Math.max(MIN_FONT_PX, full * ONE_LINE_MIN), 1)) shrinkTo(MIN_FONT_PX, maxLines);

  // The stylesheet only makes the band taller than usual when the lines inside it need the room
  root.style.setProperty("--kma-content-height", `${root.querySelector(".kma-content").offsetHeight}px`);
}

export const loadFont = () => document.fonts.load(`600 40px ${FONT}`).catch(() => {});

const wait = ms => new Promise(resolve => setTimeout(resolve, ms));

async function play(announcement, { speed = 1, onStart } = {}) {
  const seconds = STYLES[announcement.style].seconds * speed;
  // Measuring with the fallback font would give the wrong size, but a slow font must not hold up the moment
  await Promise.race([loadFont(), wait(FONT_TIMEOUT_MS)]);

  const root = build(announcement, seconds);
  document.body.append(root);
  try {
    fit(root);
    onStart?.();
    await wait(seconds * 1000);
  } finally {
    root.remove();
  }
}
