import { MODULE_ID, STYLES } from "./styles.js";
import { button, el, group } from "./dom.js";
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
  #onSave;

  constructor({ onSave, ...options } = {}) {
    super(options);
    this.#onSave = onSave;
  }

  async _renderHTML() {
    const form = el("form", { className: "kma-form standard-form", autocomplete: "off" },
      el("p", { className: "hint", textContent: L("DefaultsHint") }),
      el("div", { className: "kma-sound-grid" }, ...Object.keys(STYLES).map(style => this.#row(style))),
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

  #row(style) {
    const settings = soundSettings(style);
    const slider = new foundry.applications.elements.HTMLRangePickerElement({ value: settings.volume, min: 0, max: 100, step: 5 });
    slider.name = `${style}Volume`;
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
    ui.notifications.info(L("Saved"));
    this.#onSave?.();
    this.close();
  }
}
