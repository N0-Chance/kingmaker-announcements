import { el, group, iconButton } from "./dom.js";
import { CUSTOM, STANDARD, availableSounds, isChoosable, tryOut } from "./sounds.js";

const L = key => game.i18n.localize(`KMA.Sounds.${key}`);
export const soundName = id => (id === CUSTOM ? L("Custom") : L(`Names.${id}`));

/** A sound dropdown with a play button, and a box for the GM's own file that only shows when it's needed. */
export class SoundChooser {
  /**
   * @param {object} options
   * @param {string} options.id
   * @param {string} options.choiceName  name of the dropdown
   * @param {string} options.fileName    name of the file box
   * @param {(value: { choice: string, file: string }) => { src: string, volume: number }} options.resolve what to play
   * @param {HTMLElement[]} [options.extras] more buttons for the same row
   */
  constructor({ id, choiceName, fileName, resolve, extras = [] }) {
    this.select = el("select", { id, name: choiceName }, this.standard = new Option("", STANDARD));
    for (const [key, sounds] of Object.entries(availableSounds())) {
      this.select.append(el("optgroup", { label: L(`Groups.${key}`) }, ...sounds.map(sound => new Option(soundName(sound), sound))));
    }
    this.select.append(new Option(soundName(CUSTOM), CUSTOM));
    this.picker = foundry.applications.elements.HTMLFilePickerElement.create({ name: fileName, value: "", type: "audio" });

    const play = iconButton("play", "fa-solid fa-play", L("Play"));
    play.addEventListener("click", () => { const { src, volume } = resolve(this.value); tryOut(src, volume); });
    this.select.addEventListener("change", () => this.#showFile());
    this.row = group(L("Sound"), [this.select, play, ...extras]);
    this.fileRow = group(L("File"), [this.picker]);
    this.#showFile();
  }

  #showFile() {
    this.fileRow.hidden = this.select.value !== CUSTOM;
  }

  /** What is chosen. Choosing "my own file" without giving one counts as the standard sound. */
  get value() {
    const file = (this.picker.value ?? this.picker.getAttribute("value") ?? "").trim();
    if (this.select.value !== CUSTOM) return { choice: this.select.value, file: "" };
    return file ? { choice: CUSTOM, file } : { choice: STANDARD, file: "" };
  }

  set value({ choice, file }) {
    this.select.value = isChoosable(choice) ? choice : STANDARD; // it may belong to a module that is now off
    // Foundry's file box can't take a value until it is on the page, but it reads the attribute when it gets there
    if (this.picker.isConnected) this.picker.value = file;
    else this.picker.setAttribute("value", file);
    this.#showFile();
  }

  set standardLabel(text) {
    this.standard.textContent = text;
  }
}
