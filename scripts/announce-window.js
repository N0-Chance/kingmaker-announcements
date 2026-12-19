import { MODULE_ID, STYLES } from "./styles.js";
import { MAX_LENGTH, clean, fill, nameIn, toTemplate, usesName } from "./announcement.js";
import { button, el, group, iconButton } from "./dom.js";
import { MAX_LABEL, deletePreset, labelFor, presetsFor, savePreset } from "./presets.js";
import { SoundChooser, soundName } from "./sound-chooser.js";
import { SoundWindow } from "./sound-window.js";
import { announcementFile, defaultSound, soundSettings, stopTrying } from "./sounds.js";

const { ApplicationV2, DialogV2 } = foundry.applications.api;
const LINES = ["above", "text", "below"];
const L = key => game.i18n.localize(`KMA.Window.${key}`);

/** The one selected token, or null when none or several are selected. */
function selectedToken() {
  const controlled = globalThis.canvas?.tokens?.controlled ?? [];
  return controlled.length === 1 ? controlled[0].document : null;
}

const isNameHidden = token => game.pf2e?.settings?.tokens?.nameVisibility === true && token.playersCanSeeName === false;

/** Where the GM composes an announcement. It knows nothing about delivery: it hands the result to `announce` or `preview`. */
export class AnnounceWindow extends ApplicationV2 {
  static DEFAULT_OPTIONS = {
    id: `${MODULE_ID}-window`,
    classes: ["kma-window"],
    window: { title: "KMA.Window.Title", icon: "fa-solid fa-bullhorn" },
    position: { width: 520 }
  };

  #announce;
  #preview;
  #fields;
  #preset = null; // the preset in use
  #applied = {}; // what it put in each line, to tell the GM's own typing apart
  #sound; // the sound chooser
  #appliedSound = null; // the sound it chose, to tell the GM's own choice apart
  #hiddenName = null; // a token's name that players can't see, once it has been filled in

  #forScene;

  /**
   * @param {object} options
   * @param {(announcement: object) => void} options.announce
   * @param {(announcement: object) => void} options.preview
   * @param {{name: string, current: object | null}} [options.forScene] compose for a scene instead of sending now:
   *   leaves out who it is for and the chat log, and starts from the scene's current announcement or name
   */
  constructor({ announce, preview, forScene, ...options }) {
    if (forScene) options.window = { ...AnnounceWindow.DEFAULT_OPTIONS.window, title: game.i18n.format("KMA.Scene.WindowTitle", { name: forScene.name }) };
    super(options);
    this.#forScene = forScene;
    this.#announce = announce;
    this.#preview = preview;
  }

  async _renderHTML() {
    const id = name => `${this.id}-${name}`;
    const f = this.#fields = {
      style: el("select", { id: id("style"), name: "style" }, ...Object.keys(STYLES).map(key => new Option(game.i18n.localize(`KMA.Style.${key}`), key))),
      preset: el("select", { id: id("preset"), name: "preset" }),
      name: el("input", { id: id("name"), name: "name", type: "text", maxLength: MAX_LENGTH, autocomplete: "off" }),
      above: el("input", { id: id("above"), name: "above", type: "text", maxLength: MAX_LENGTH, autocomplete: "off", placeholder: L("AboveExample") }),
      text: el("textarea", { id: id("text"), name: "text", rows: 2, maxLength: MAX_LENGTH }),
      below: el("input", { id: id("below"), name: "below", type: "text", maxLength: MAX_LENGTH, autocomplete: "off", placeholder: L("BelowExample") }),
      audience: el("select", { id: id("audience"), name: "audience" }, new Option(L("Everyone"), "everyone"), new Option(L("Chosen"), "chosen")),
      insist: el("input", { id: id("insist"), name: "insist", type: "checkbox" }),
      chat: el("input", { id: id("chat"), name: "chat", type: "checkbox" })
    };
    f.warning = el("p", { className: "hint kma-warning", hidden: true });
    f.players = el("div", { className: "kma-players", hidden: true }, ...this.#playerBoxes());

    f.delete = iconButton("delete", "fa-solid fa-trash", game.i18n.localize("KMA.Preset.Delete"));
    f.save = button("save", "fa-solid fa-floppy-disk", L("Save"));
    f.reset = button("reset", "fa-solid fa-rotate-left", L("Reset"));
    f.previewButton = button("preview", "fa-solid fa-eye", L("Preview"));

    const tick = (box, label, tooltip) => { const node = el("label", { className: "checkbox" }, box, ` ${label}`); if (tooltip) node.dataset.tooltip = tooltip; return node; };
    const defaults = button("defaults", "fa-solid fa-sliders", L("Defaults"));
    defaults.dataset.tooltip = L("DefaultsHint");
    defaults.addEventListener("click", () => this.#openDefaults());
    this.#sound = new SoundChooser({
      id: id("sound"), choiceName: "sound", fileName: "soundFile", extras: [defaults],
      resolve: ({ choice, file }) => ({ src: announcementFile({ style: f.style.value, sound: choice, soundFile: file }), volume: soundSettings(f.style.value).volume, insist: f.insist.checked })
    });

    const form = el("form", { className: "kma-form standard-form", autocomplete: "off" },
      group(L("Style"), [f.style]),
      group(L("Preset"), [f.preset, f.delete]),
      group(L("Name"), [f.name], f.warning),
      el("fieldset", {}, el("legend", { textContent: L("Lines") }),
        f.aboveGroup = group(L("Above"), [f.above]),
        group(L("Text"), [f.text]),
        f.belowGroup = group(L("Below"), [f.below]),
        el("div", { className: "kma-text-buttons" }, f.save, f.reset)),
      this.#sound.row,
      this.#sound.fileRow,
      ...(this.#forScene ? [] : [group(L("Audience"), [f.audience]), f.players]),
      group(L("Options"), [tick(f.insist, L("Insist"), L("InsistHint")), ...(this.#forScene ? [] : [tick(f.chat, L("Chat"))])]),
      el("footer", { className: "form-footer" },
        f.previewButton,
        this.#forScene ? button("announce", "fa-solid fa-check", game.i18n.localize("KMA.Scene.Use"), "submit") : button("announce", "fa-solid fa-bullhorn", L("Announce"), "submit")));

    f.style.addEventListener("change", () => { this.#showStyle(); this.#listPresets(); });
    f.preset.addEventListener("change", () => { this.#usePreset(f.preset.value); this.#apply(); });
    f.name.addEventListener("input", () => this.#nameTyped());
    f.text.addEventListener("input", () => this.#textTyped());
    for (const key of ["above", "below"]) f[key].addEventListener("input", () => this.#update());
    f.reset.addEventListener("click", () => this.#apply());
    f.save.addEventListener("click", () => this.#save());
    f.delete.addEventListener("click", () => this.#delete());
    f.audience.addEventListener("change", () => { f.players.hidden = f.audience.value !== "chosen"; });
    f.previewButton.addEventListener("click", () => this.#submit("preview"));
    form.addEventListener("submit", event => { event.preventDefault(); this.#submit("announce"); });

    if (this.#forScene) f.style.value = this.#forScene.current?.style ?? "place";
    this.#showStyle();
    this.#listPresets();
    if (!this.#forScene) this.useSelectedToken();
    else if (this.#forScene.current) this.#load(this.#forScene.current);
    else {
      f.name.value = this.#forScene.name;
      this.#nameTyped();
    }
    return form;
  }

  _replaceHTML(result, content) {
    content.replaceChildren(result);
  }

  async _onFirstRender(context, options) {
    await super._onFirstRender(context, options);
    this.#focusNext();
  }

  _onClose(options) {
    super._onClose(options);
    stopTrying();
  }

  /** Take the name from the selected token, if exactly one is selected. */
  useSelectedToken() {
    const token = selectedToken();
    if (!token) return;
    this.#hiddenName = isNameHidden(token) ? token.name : null;
    this.#fields.name.value = token.name;
    this.#nameTyped();
  }

  /** Show an existing announcement, under the preset it came from if that can still be recognised. */
  #load(announcement) {
    const f = this.#fields, { readyMade, mine } = presetsFor(announcement.style);
    const nameFor = preset => nameIn(preset.text, announcement.text) ?? "";
    const isFrom = preset => LINES.every(key => fill(preset[key], nameFor(preset)) === announcement[key]);
    const matches = [...mine, ...readyMade].filter(isFrom);
    const preset = matches.find(({ sound }) => sound === announcement.sound) ?? matches[0];
    if (preset) this.#usePreset(preset.id);
    f.name.value = nameFor(this.#preset);
    this.#apply();
    for (const key of LINES) f[key].value = announcement[key];
    this.#sound.value = { choice: announcement.sound, file: announcement.soundFile };
    f.insist.checked = announcement.insist;
    this.#update();
  }

  #playerBoxes() {
    const players = game.users.filter(user => !user.isGM);
    if (!players.length) return [el("p", { className: "hint", textContent: L("NoPlayers") })];
    return players.map(user => el("label", { className: "checkbox" },
      el("input", { type: "checkbox", name: "user", value: user.id, disabled: !user.active }),
      ` ${user.name}${user.active ? "" : ` (${L("Offline")})`}`));
  }

  /* ---------- Types and presets ---------- */

  #showStyle() {
    const f = this.#fields, style = STYLES[f.style.value];
    f.aboveGroup.hidden = !style.above;
    f.belowGroup.hidden = !style.below;
    f.chat.checked = style.chat;
    this.#nameDefaultSound();
  }

  #nameDefaultSound() {
    this.#sound.standardLabel = game.i18n.format("KMA.Window.DefaultSound", { name: soundName(defaultSound(this.#fields.style.value)) });
  }

  #openDefaults() {
    const open = foundry.applications.instances.get(SoundWindow.DEFAULT_OPTIONS.id);
    if (open) return open.bringToFront();
    new SoundWindow({ onSave: () => this.#nameDefaultSound() }).render({ force: true });
  }

  /** Whether the main text is still the preset's, with or without a name filled in. */
  #isPresetText() {
    const { value } = this.#fields.text;
    return !value.trim() || value === this.#applied.text || nameIn(this.#preset.text, value) !== null;
  }

  /** List the presets of the current type and switch to its first, keeping any lines and sound the GM chose. */
  #listPresets() {
    const f = this.#fields, { readyMade, mine } = presetsFor(f.style.value);
    const options = presets => presets.map(preset => new Option(preset.label, preset.id));
    f.preset.replaceChildren(el("optgroup", { label: L("ReadyMade") }, ...options(readyMade)));
    if (mine.length) f.preset.append(el("optgroup", { label: L("Mine") }, ...options(mine)));

    const own = this.#preset ? LINES.filter(key => (key === "text" ? !this.#isPresetText() : f[key].value !== this.#applied[key])).map(key => [key, f[key].value]) : [];
    const sound = this.#sound.value, isOwnSound = this.#preset && !this.#isAppliedSound(sound);
    const insist = f.insist.checked, isOwnInsist = this.#preset && insist !== this.#preset.insist;
    this.#usePreset(f.preset.value);
    this.#apply();
    for (const [key, value] of own) f[key].value = value;
    if (isOwnSound) this.#sound.value = sound;
    if (isOwnInsist) f.insist.checked = insist;
    this.#update();
  }

  #isAppliedSound({ choice, file }) {
    return choice === this.#appliedSound.choice && file === this.#appliedSound.file;
  }

  /** Switch to a preset and its sound. Its text is left to #apply. */
  #usePreset(id) {
    const f = this.#fields, { readyMade, mine } = presetsFor(f.style.value);
    this.#preset = [...readyMade, ...mine].find(preset => preset.id === id);
    f.preset.value = id;
    f.delete.hidden = !this.#preset.isSaved;
    this.#sound.value = { choice: this.#preset.sound, file: this.#preset.soundFile };
    this.#appliedSound = this.#sound.value;
    f.insist.checked = this.#preset.insist;
    f.name.disabled = !LINES.some(key => usesName(this.#preset[key]));
    f.name.placeholder = L(f.name.disabled ? "NameUnused" : "NameExample");
  }

  /** Fill every line from the preset and the name. */
  #apply() {
    for (const key of LINES) this.#fill(key);
    this.#update();
  }

  #fill(key) {
    this.#fields[key].value = this.#applied[key] = fill(this.#preset[key], this.#fields.name.value);
  }

  /** Put the name into every line that is still the preset's. */
  #nameTyped() {
    if (this.#isPresetText()) this.#fill("text");
    this.#fillAround();
  }

  /** A name typed straight into the preset's text counts as typing it in the name box. */
  #textTyped() {
    const name = nameIn(this.#preset.text, this.#fields.text.value);
    if (name !== null) this.#fields.name.value = name;
    this.#fillAround();
  }

  #fillAround() {
    for (const key of ["above", "below"]) if (this.#fields[key].value === this.#applied[key]) this.#fill(key);
    this.#update();
  }

  #update() {
    const f = this.#fields, hidden = this.#hiddenName;
    f.reset.disabled = LINES.every(key => f[key].value === fill(this.#preset[key], f.name.value));
    const reveals = !!hidden && LINES.some(key => f[key].value.includes(hidden));
    f.warning.hidden = !reveals;
    f.warning.textContent = reveals ? game.i18n.format("KMA.Window.HiddenName", { name: hidden }) : "";
  }

  #focusNext() {
    const { name, text } = this.#fields;
    (name.disabled || name.value.trim() ? text : name).focus();
  }

  /** Saving keeps the preset's name if its text is the same or it is the GM's own, and otherwise avoids names in use. */
  #suggestLabel(lines, current = this.#preset) {
    if (current.isSaved || LINES.every(key => lines[key].trim() === current[key].trim())) return current.label;
    const { readyMade, mine } = presetsFor(this.#fields.style.value), label = labelFor(lines);
    return [...readyMade, ...mine].some(preset => preset.label === label) ? labelFor(lines, { full: true }) : label;
  }

  async #save() {
    const f = this.#fields, style = f.style.value, current = this.#preset, { choice: sound, file: soundFile } = this.#sound.value, insist = f.insist.checked, name = f.name.value.trim();
    const typed = Object.fromEntries(LINES.map(key => [key, key === "text" || STYLES[style][key] ? f[key].value : ""]));
    const withSlot = Object.fromEntries(LINES.map(key => [key, toTemplate(typed[key], current[key], name)]));
    if (!withSlot.text) return this.#warnUnfinished();
    const canChoose = !!name && LINES.some(key => usesName(withSlot[key]));
    const suggestion = this.#suggestLabel(withSlot);

    // Foundry turns the content into a string, which keeps attributes but not properties: hence setAttribute
    const input = attributes => { const node = el("input"); for (const [key, value] of Object.entries(attributes)) node.setAttribute(key, value); return node; };
    const content = el("div", {},
      group(game.i18n.localize("KMA.Preset.Name"), [input({ type: "text", name: "label", value: suggestion, maxlength: MAX_LABEL, autofocus: "" })],
        el("p", { className: "hint", textContent: game.i18n.localize("KMA.Preset.Hint") })));
    if (canChoose) {
      content.append(group(game.i18n.localize("KMA.Preset.Slot"), [input({ type: "checkbox", name: "slot", checked: "" })],
        el("p", { className: "hint", textContent: game.i18n.format("KMA.Preset.SlotHint", { name }) })));
    }
    const answer = await DialogV2.input({
      window: { title: "KMA.Preset.SaveTitle", icon: "fa-solid fa-floppy-disk" },
      content,
      ok: { label: "KMA.Preset.Save", icon: "fa-solid fa-floppy-disk" }
    });
    if (!answer) return;

    const lines = canChoose && !answer.slot ? typed : withSlot;
    let label = String(answer.label ?? "").trim().slice(0, MAX_LABEL);
    if (!label || (label === suggestion && !current.isSaved)) label = this.#suggestLabel(lines, current); // the suggestion assumed a slot
    const preset = await savePreset(style, { label, ...lines, sound, soundFile, insist });
    ui.notifications.info(game.i18n.format("KMA.Preset.Saved", { label }));
    if (f.style.value !== style) return; // the GM moved on to another type while the dialog was open
    this.#listPresets();
    this.#usePreset(preset.id);
    this.#apply();
  }

  async #delete() {
    const style = this.#fields.style.value, { id, label, isStandIn } = this.#preset;
    const sure = await DialogV2.confirm({
      window: { title: "KMA.Preset.Delete", icon: "fa-solid fa-trash" },
      content: el("div", {}, el("p", { textContent: game.i18n.format(isStandIn ? "KMA.Preset.RestoreConfirm" : "KMA.Preset.DeleteConfirm", { label }) }))
    });
    if (!sure) return;
    await deletePreset(style, id);
    if (this.#fields.style.value !== style) return;
    this.#listPresets();
    const original = isStandIn && presetsFor(style).readyMade.find(preset => preset.label.toLowerCase() === label.toLowerCase());
    if (original) { this.#usePreset(original.id); this.#apply(); }
  }

  /* ---------- Sending ---------- */

  #warnUnfinished() {
    ui.notifications.warn(L("Unfinished"));
    this.#focusNext();
  }

  #submit(action) {
    const f = this.#fields;
    const { choice: sound, file: soundFile } = this.#sound.value;
    const announcement = clean({ style: f.style.value, above: f.above.value, text: f.text.value, below: f.below.value, sound, soundFile, insist: f.insist.checked });
    const template = this.#preset.text, isNameMissing = usesName(template) && f.text.value.trim() === fill(template, "").trim();
    const unfinished = !announcement || isNameMissing || LINES.some(key => usesName(announcement[key]));
    if (unfinished) return this.#warnUnfinished();
    if (action === "preview") return this.#preview(announcement);

    if (this.#forScene) {
      this.#announce(announcement);
      this.close();
      return;
    }
    const users = f.audience.value === "chosen" ? [...f.players.querySelectorAll("input:checked")].map(box => box.value) : undefined;
    if (users && !users.length) return ui.notifications.warn(L("NeedsPlayers"));
    this.#announce({ ...announcement, users, chat: f.chat.checked });
    this.close();
  }
}
