import { MODULE_ID } from "./styles.js";
import { clean } from "./announcement.js";
import { AnnounceWindow } from "./announce-window.js";
import { button, el, group } from "./dom.js";
import { announcementFile, preloadSound } from "./sounds.js";

/**
 * An announcement kept on a scene, in a flag, and shown to each player as they arrive. Every browser does this for
 * itself, so no GM has to be there. Only people who may edit the scene can set it.
 * The flag is an announcement plus `when` ("first" or "always") and `id`. Users remember the `id` they have seen for
 * each scene, so a new one means everybody sees it again.
 */
const FLAG = "onLoad";
const SEEN = "seen";
const PAUSE_MS = 1000; // let the map appear first
const L = (key, data) => game.i18n.format(`KMA.Scene.${key}`, data ?? {});

/** @returns {object | null} */
export function sceneAnnouncement(scene) {
  const data = scene?.getFlag(MODULE_ID, FLAG), announcement = clean(data);
  return announcement && { ...announcement, when: data.when === "always" ? "always" : "first", id: String(data.id ?? "") };
}

/* ---------- Arriving ---------- */

const hasSeen = (scene, { id }) => game.user.getFlag(MODULE_ID, SEEN)?.[scene.id] === id;
let place = null; // the ID of the scene this browser is in
let visit = 0;

/** @param {(announcement: object) => void} show */
async function greet(scene, show) {
  const announcement = sceneAnnouncement(scene), thisVisit = ++visit;
  if (!announcement) return;
  if (game.user.isGM && !scene.active) return; // a GM looking around isn't arriving
  if (announcement.when === "first" && hasSeen(scene, announcement)) return;

  // Right after joining, browsers hold sound back until the first click. Waiting for it keeps sight and sound together.
  if (game.audio.locked) await game.audio.unlock;
  await new Promise(resolve => setTimeout(resolve, PAUSE_MS));
  if (thisVisit !== visit) return; // already gone somewhere else

  show(announcement);
  if (announcement.when === "first") await game.user.update({ [`flags.${MODULE_ID}.${SEEN}.${scene.id}`]: announcement.id });
}

export function registerSceneAnnouncements({ show }) {
  const arrive = scene => greet(scene, show).catch(err => console.error(`${MODULE_ID} |`, err));

  Hooks.on("canvasInit", () => {
    const announcement = sceneAnnouncement(canvas.scene);
    if (announcement) preloadSound(announcementFile(announcement));
  });

  // Foundry also calls this when the map is redrawn or someone changes level, which isn't arriving
  Hooks.on("canvasReady", () => {
    const { scene } = canvas;
    if (!scene || scene.id === place) return;
    place = scene.id;
    arrive(scene);
  });

  // A GM is often looking at a scene already when they activate it. This lets them see what the players see.
  Hooks.on("updateScene", (scene, changes) => {
    if (changes.active && game.user.isGM && scene.id === place && scene.id === canvas.scene?.id) arrive(scene);
  });

  Hooks.on("renderSceneConfig", (app, element) => addToSceneConfig(app, element, show));
}

/* ---------- The scene's settings ---------- */

const states = new WeakMap(); // what is chosen in each open panel, saved or not, so that redrawing it loses nothing

const summary = ({ style, above, text, below }) => `${game.i18n.localize(`KMA.Style.${style}`)}: ${[above, text, below].filter(Boolean).join(" / ")}`;

function addToSceneConfig(app, element, show) {
  const tab = element.querySelector('.tab[data-tab="misc"]');
  if (!tab || tab.querySelector(".kma-scene")) return;
  const scene = app.document;
  if (!states.has(app)) {
    const saved = sceneAnnouncement(scene);
    states.set(app, { announcement: saved, saved, savedId: saved?.id ?? null, when: saved?.when ?? "first", again: false, window: null });
    app.addEventListener("close", () => { states.get(app)?.window?.close(); states.delete(app); }, { once: true });
  }
  const state = states.get(app);

  // The one field that is saved, by Foundry, along with the rest of the panel
  const field = el("input", { type: "hidden", name: `flags.${MODULE_ID}.${FLAG}` });
  field.dataset.dtype = "JSON";
  const text = el("p", { className: "kma-scene-summary" });
  const choose = button("scene-choose", "fa-solid fa-bullhorn", "");
  const label = el("span");
  choose.append(label);
  const remove = button("scene-remove", "fa-solid fa-trash", L("Remove"));
  const when = el("select", { id: `${app.id}-kma-when` }, new Option(L("First"), "first"), new Option(L("Always"), "always"));
  const again = el("input", { id: `${app.id}-kma-again`, type: "checkbox" });
  const whenRow = group(L("When"), [when]), againRow = group(L("Again"), [again]);

  const refresh = state.refresh = () => {
    const { announcement } = state, isFirst = state.when === "first";
    text.textContent = announcement ? summary(announcement) : L("None");
    label.textContent = ` ${L(announcement ? "Change" : "Choose")}`;
    remove.hidden = whenRow.hidden = !announcement;
    againRow.hidden = !announcement || !isFirst || !state.savedId;
    when.value = state.when;
    again.checked = state.again;
    const id = state.savedId && !state.again ? state.savedId : (state.newId ??= foundry.utils.randomID());
    field.value = JSON.stringify(announcement && { ...announcement, when: state.when, id });
  };

  choose.addEventListener("click", async () => {
    await state.window?.close();
    state.window = new AnnounceWindow({
      id: `${MODULE_ID}-scene-${scene.id}`,
      forScene: { name: scene.navName || scene.name, current: state.announcement },
      announce: announcement => {
        state.announcement = announcement;
        // Different words are news, even to players who saw the old ones. The GM can untick this after fixing a typo.
        state.again = !!state.saved && summary(announcement) !== summary(state.saved);
        state.refresh();
      },
      preview: show
    });
    state.window.render({ force: true });
  });
  remove.addEventListener("click", () => { state.announcement = null; refresh(); });
  when.addEventListener("change", () => { state.when = when.value; refresh(); });
  again.addEventListener("change", () => { state.again = again.checked; refresh(); });

  tab.append(el("fieldset", { className: "kma-scene" }, el("legend", { textContent: L("Legend") }),
    field, text, el("div", { className: "kma-scene-buttons" }, choose, remove), whenRow, againRow,
    el("p", { className: "hint", textContent: L("Hint") })));
  refresh();
}
