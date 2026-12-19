import { MODULE_ID, STYLES } from "./styles.js";
import { clean, pickSound } from "./announcement.js";
import { enqueue, loadFont } from "./overlay.js";
import { AnnounceWindow } from "./announce-window.js";
import { registerPresets } from "./presets.js";

const SCRIPT_VERSION = "0.2.1"; // kept in step with module.json by tools/release.sh
const QUERY = `${MODULE_ID}.show`;
const REPLY_TIMEOUT_MS = 5000;

const setting = key => game.settings.get(MODULE_ID, key);

/* ---------- Showing ---------- */

const canBorrow = id => setting("useRpgNumbers") && game.modules.get(id)?.active === true;
const soundFor = style => pickSound(style, setting(`${style}Sound`), canBorrow);

/** Fetch the sounds in use ahead of time, so the first announcement isn't late. */
function preloadSounds() {
  for (const src of new Set(Object.keys(STYLES).map(soundFor))) {
    foundry.audio.AudioHelper.preloadSound(src).catch(err => console.warn(`${MODULE_ID} | could not load ${src}`, err));
  }
}

function playSound(style) {
  const volume = setting(`${style}Volume`) / 100;
  // Browsers hold sound back until the page is first clicked. Playing it then would be long after the moment.
  if (!volume || game.audio.locked) return;
  foundry.audio.AudioHelper.play({ src: soundFor(style), volume, channel: "interface" }, false);
}

function show(announcement) {
  return enqueue(announcement, { speed: setting("duration"), onStart: () => playSound(announcement.style) });
}

/**
 * Runs on each player's browser when the GM announces something. Any player may send a query, so the sender has
 * to be checked; Foundry fills in `user` from the server's record of who sent it, so it can't be forged.
 */
function onQuery(data, { user } = {}) {
  if (!user?.isGM) throw new Error("Only a GM can make announcements");
  const announcement = clean(data);
  if (!announcement) throw new Error("Not a valid announcement");
  show(announcement); // not awaited: reply now, not when it has left the screen
  return true;
}

/* ---------- Announcing ---------- */

async function deliver(user, announcement) {
  const tooLate = new Promise((_, reject) => setTimeout(() => reject(new Error("No reply")), REPLY_TIMEOUT_MS));
  await Promise.race([user.query(QUERY, announcement, { timeout: REPLY_TIMEOUT_MS }), tooLate]);
}

function recordInChat({ style, text, above, below }, recipients) {
  const card = document.createElement("div");
  card.className = `kma-card kma-card-${style}`;
  for (const [name, value] of Object.entries({ above, text, below })) {
    if (!value) continue;
    const line = document.createElement("p");
    line.className = `kma-card-${name}`;
    line.textContent = value;
    card.append(line);
  }
  return ChatMessage.create({
    content: card.outerHTML,
    speaker: { alias: game.i18n.localize("KMA.Title") },
    whisper: recipients ? [game.user.id, ...recipients.map(user => user.id)] : []
  });
}

/**
 * Announce something to the table.
 * @param {object} options
 * @param {"banner"|"dire"|"place"|"remember"} options.style
 * @param {string} options.text
 * @param {string} [options.above]  smaller line above (not for "remember")
 * @param {string} [options.below]  smaller line below (not for "remember")
 * @param {string[]} [options.users] user IDs or names to show it to; everyone if left out
 * @param {boolean} [options.chat]  record it in the chat log; each style has its own default
 */
async function announce({ users, chat, ...data }) {
  if (!game.user.isGM) return ui.notifications.warn(game.i18n.localize("KMA.GMOnly"));
  const announcement = clean(data);
  if (!announcement) throw new Error(`${MODULE_ID} | announce() needs some text and a style: ${Object.keys(STYLES).join(", ")}`);

  const chosen = users && game.users.filter(user => users.includes(user.id) || users.includes(user.name));
  const recipients = (chosen ?? game.users.contents).filter(user => user.active && user.id !== game.user.id);

  show(announcement);
  if (chat ?? STYLES[announcement.style].chat) recordInChat(announcement, chosen).catch(err => console.error(`${MODULE_ID} |`, err));

  const results = await Promise.allSettled(recipients.map(user => deliver(user, announcement)));
  const missed = recipients.filter((_, i) => results[i].status === "rejected").map(user => user.name);
  if (missed.length) ui.notifications.warn(game.i18n.format("KMA.Missed", { names: missed.join(", ") }));
}

function open() {
  if (!game.user.isGM) return ui.notifications.warn(game.i18n.localize("KMA.GMOnly"));
  const existing = foundry.applications.instances.get(`${MODULE_ID}-window`);
  if (existing) {
    existing.useSelectedToken();
    existing.bringToFront();
    return existing;
  }
  const app = new AnnounceWindow({ announce, preview: show });
  app.render({ force: true });
  return app;
}

/* ---------- Startup ---------- */

function registerSettings() {
  const world = { scope: "world", config: true };
  game.settings.register(MODULE_ID, "duration", {
    ...world, name: "KMA.Settings.Duration", hint: "KMA.Settings.DurationHint",
    type: Number, default: 1, range: { min: 0.5, max: 2, step: 0.1 }
  });
  game.settings.register(MODULE_ID, "useRpgNumbers", {
    ...world, name: "KMA.Settings.UseRpgNumbers", hint: "KMA.Settings.UseRpgNumbersHint",
    type: Boolean, default: true, onChange: preloadSounds
  });
  for (const [id, style] of Object.entries(STYLES)) {
    game.settings.register(MODULE_ID, `${id}Sound`, {
      ...world, name: `KMA.Settings.${id}Sound`, hint: "KMA.Settings.SoundHint",
      type: String, default: "", filePicker: "audio", onChange: preloadSounds
    });
    game.settings.register(MODULE_ID, `${id}Volume`, {
      ...world, name: `KMA.Settings.${id}Volume`, hint: "KMA.Settings.VolumeHint",
      type: Number, default: style.volume, range: { min: 0, max: 100, step: 5 }
    });
  }
  game.settings.register(MODULE_ID, "macroCreated", { scope: "world", config: false, type: Boolean, default: false });
}

/** Made once per world, so that deleting the macro keeps it deleted. */
async function createMacro() {
  if (game.users.activeGM?.id !== game.user.id || setting("macroCreated")) return;
  await Macro.create({
    name: game.i18n.localize("KMA.MacroName"),
    type: "script",
    img: "icons/tools/instruments/horn-white-gray.webp",
    command: `game.modules.get("${MODULE_ID}").api.open();`
  });
  await game.settings.set(MODULE_ID, "macroCreated", true);
  ui.notifications.info(game.i18n.localize("KMA.MacroCreated"));
}

Hooks.once("init", () => {
  registerSettings();
  registerPresets();
  CONFIG.queries[QUERY] = onQuery;
  game.modules.get(MODULE_ID).api = { open, announce };
});

Hooks.once("ready", () => {
  const { version } = game.modules.get(MODULE_ID);
  if (version !== SCRIPT_VERSION) {
    ui.notifications.error(game.i18n.format("KMA.StaleScript", { script: SCRIPT_VERSION, version }), { permanent: true });
  }
  preloadSounds();
  loadFont();
  createMacro().catch(err => console.error(`${MODULE_ID} |`, err));
});
