import { MODULE_ID, STYLES } from "./styles.js";
import { button, el, group } from "./dom.js";
import { LOUDNESS_SETTINGS } from "./loudness.js";
import { SoundChooser, soundName } from "./sound-chooser.js";
import { soundFile, soundSettings, standardSound, stopTrying } from "./sounds.js";

const { ApplicationV2 } = foundry.applications.api;
const L = (key, data) => game.i18n.format(`KMA.Sounds.${key}`, data ?? {});

/** Where the GM sets the default sound and the volume of each announcement type. Opened from the announcement window. */
export class SoundWindow extends ApplicationV2 {
  static DEFAULT_OPTIONS = {
    id: `${MODULE_ID}-sounds`,
    classes: ["kma-window"],
    window: { title: "KMA.Sounds.Title", icon: "fa-solid fa-volume-high" },
    position: { width: 820 }
  };

  #rows = {};
  #loudness = {};
  #onSave;

  constructor({ onSave, ...options } = {}) {
    super(options);
    this.#onSave = onSave;
  }

  async _renderHTML() {
    const form = el("form", { className: "kma-form standard-form", autocomplete: "off" },
      el("p", { className: "hint", textContent: L("DefaultsHint") }),
      el("div", { className: "kma-sound-grid" }, ...this.#boxes()),
      el("footer", { className: "form-footer" }, button("save-sounds", "fa-solid fa-floppy-disk", L("Save"), "submit")));
    form.addEventListener("submit", event => { event.preventDefault(); this.#save(); });
    return form;
  }

  _replaceHTML(result, content) {
    content.replaceChildren(result);
  }

  _onClose(options) {
    super._onClose(options);
    stopTrying();
  }

  /** A box for each type, with the one about quiet players after Place Discovered so the Remembered pair stays side by side. */
  #boxes() {
    const boxes = Object.keys(STYLES).map(style => this.#row(style));
    boxes.splice(Object.keys(STYLES).indexOf("rememberGood"), 0, this.#loudnessBox());
    return boxes;
  }

  #slider(name, value) {
    const slider = new foundry.applications.elements.HTMLRangePickerElement({ value, min: 0, max: 100, step: 5 });
    slider.name = name;
    return slider;
  }

  #loudnessBox() {
    for (const key of Object.keys(LOUDNESS_SETTINGS)) this.#loudness[key] = this.#slider(key, game.settings.get(MODULE_ID, key));
    const box = el("fieldset", { className: "kma-loudness" }, el("legend", { textContent: L("Loudness") }),
      group(L("Everything"), [this.#loudness.minimumLoudness]),
      group(L("Insisted"), [this.#loudness.insistLoudness]));
    box.dataset.tooltip = L("LoudnessHint");
    return box;
  }

  #row(style) {
    const settings = soundSettings(style), slider = this.#slider(`${style}Volume`, settings.volume);
    const chooser = new SoundChooser({
      id: `${this.id}-${style}`, choiceName: `${style}Choice`, fileName: `${style}Sound`,
      resolve: ({ choice, file }) => ({ src: soundFile(style, choice, file), volume: Number(slider.value) })
    });
    chooser.standardLabel = L("Standard", { name: soundName(standardSound(style)) });
    chooser.value = settings;
    this.#rows[style] = { chooser, slider };
    return el("fieldset", { className: `kma-sound-${style}` }, el("legend", { textContent: game.i18n.localize(`KMA.Style.${style}`) }),
      chooser.row, chooser.fileRow, group(L("Volume"), [slider]));
  }

  async #save() {
    for (const style of Object.keys(STYLES)) {
      const { chooser, slider } = this.#rows[style], { choice, file } = chooser.value, before = soundSettings(style);
      const changes = { Choice: [before.choice, choice], Sound: [before.file, file], Volume: [before.volume, Number(slider.value)] };
      for (const [key, [old, now]] of Object.entries(changes)) if (now !== old) await game.settings.set(MODULE_ID, style + key, now);
    }
    for (const [key, slider] of Object.entries(this.#loudness)) {
      const now = Number(slider.value);
      if (now !== game.settings.get(MODULE_ID, key)) await game.settings.set(MODULE_ID, key, now);
    }
    ui.notifications.info(L("Saved"));
    this.#onSave?.();
    this.close();
  }
}
