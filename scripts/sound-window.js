import { MODULE_ID, STYLES } from "./styles.js";
import { button, el, group, iconButton } from "./dom.js";
import { CUSTOM, STANDARD, availableSounds, playFile, soundFile, soundSettings, standardSound } from "./sounds.js";

const { ApplicationV2 } = foundry.applications.api;
const L = (key, data) => (data ? game.i18n.format(`KMA.Sounds.${key}`, data) : game.i18n.localize(`KMA.Sounds.${key}`));

/** Where the GM chooses the sound and volume of each announcement type. Opened from the module's settings. */
export class SoundWindow extends ApplicationV2 {
  static DEFAULT_OPTIONS = {
    id: `${MODULE_ID}-sounds`,
    classes: ["kma-window"],
    window: { title: "KMA.Sounds.Title", icon: "fa-solid fa-volume-high" },
    position: { width: 820 }
  };

  #rows = {};
  #playing = null; // a promise of the sound being tried out

  async _renderHTML() {
    const form = el("form", { className: "kma-form standard-form", autocomplete: "off" },
      el("div", { className: "kma-sound-grid" }, ...Object.keys(STYLES).map(style => this.#row(style))),
      el("p", { className: "hint", textContent: L("Hint") }),
      el("footer", { className: "form-footer" }, button("save-sounds", "fa-solid fa-floppy-disk", L("Save"), "submit")));
    form.addEventListener("submit", event => { event.preventDefault(); this.#save(); });
    return form;
  }

  _replaceHTML(result, content) {
    content.replaceChildren(result);
  }

  _onClose(options) {
    super._onClose(options);
    this.#stop();
  }

  #row(style) {
    const { choice, file, volume } = soundSettings(style), id = name => `${this.id}-${style}-${name}`;
    const { HTMLFilePickerElement, HTMLRangePickerElement } = foundry.applications.elements;
    const name = sound => L(`Names.${sound}`);

    const select = el("select", { id: id("choice"), name: `${style}Choice` }, new Option(L("Standard", { name: name(standardSound(style)) }), STANDARD));
    for (const [key, sounds] of Object.entries(availableSounds())) {
      select.append(el("optgroup", { label: L(`Groups.${key}`) }, ...sounds.map(sound => new Option(name(sound), sound))));
    }
    select.append(new Option(L("Custom"), CUSTOM));
    select.value = choice;
    if (!select.value) select.value = STANDARD; // a sound from a module that is now off

    const picker = HTMLFilePickerElement.create({ name: `${style}Sound`, value: file, type: "audio" });
    const slider = new HTMLRangePickerElement({ value: volume, min: 0, max: 100, step: 5 });
    slider.name = `${style}Volume`;
    const play = iconButton("play", "fa-solid fa-play", L("Play"));
    const own = group(L("File"), [picker]);
    const showOwn = () => { own.hidden = select.value !== CUSTOM; };
    showOwn();

    this.#rows[style] = { select, picker, slider };
    select.addEventListener("change", showOwn);
    play.addEventListener("click", () => this.#play(style));
    return el("fieldset", { className: `kma-sound-${style}` }, el("legend", { textContent: game.i18n.localize(`KMA.Style.${style}`) }),
      group(L("Sound"), [select, play]), own, group(L("Volume"), [slider]));
  }

  #read(style) {
    const { select, picker, slider } = this.#rows[style];
    return { choice: select.value, file: (picker.value ?? "").trim(), volume: Number(slider.value) };
  }

  async #stop() {
    const playing = this.#playing;
    this.#playing = null;
    (await playing)?.stop();
  }

  /** Try out what is chosen in the window, saved or not. Only the GM hears it. */
  #play(style) {
    const { choice, file, volume } = this.#read(style);
    this.#stop();
    this.#playing = Promise.resolve(playFile(soundFile(style, choice, file), volume)).catch(() => {
      ui.notifications.warn(L("CantPlay"));
    });
  }

  async #save() {
    for (const style of Object.keys(STYLES)) {
      const before = soundSettings(style), { choice, file, volume } = this.#read(style);
      const isCustom = choice === CUSTOM && !!file;
      const after = { Choice: choice === CUSTOM && !file ? STANDARD : choice, Sound: isCustom ? file : "", Volume: volume };
      const old = { Choice: before.choice, Sound: before.file, Volume: before.volume };
      for (const key of Object.keys(after)) if (after[key] !== old[key]) await game.settings.set(MODULE_ID, style + key, after[key]);
    }
    ui.notifications.info(L("Saved"));
    this.close();
  }
}
