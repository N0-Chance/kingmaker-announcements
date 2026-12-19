import { MODULE_ID, STYLES } from "./styles.js";
import { MAX_LENGTH, clean, fill, nameIn, toTemplate, usesName } from "./announcement.js";
import { MAX_LABEL, deletePreset, labelFor, readyMadePresets, savePreset, savedPresets } from "./presets.js";

const { ApplicationV2, DialogV2 } = foundry.applications.api;
const LINES = ["above", "text", "below"];
const L = key => game.i18n.localize(`KMA.Window.${key}`);

function el(tag, properties = {}, ...children) {
  const node = Object.assign(document.createElement(tag), properties);
  node.append(...children);
  return node;
}

function group(label, fields, hint) {
  const [field] = fields;
  const node = el("div", { className: "form-group" }, el("label", { textContent: label, htmlFor: field.id }), el("div", { className: "form-fields" }, ...fields));
  if (hint) node.append(hint);
  return node;
}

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
  #hiddenName = null; // a token's name that players can't see, once it has been filled in

  constructor({ announce, preview, ...options }) {
    super(options);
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
      chat: el("input", { id: id("chat"), name: "chat", type: "checkbox" })
    };
    f.warning = el("p", { className: "hint kma-warning", hidden: true });
    f.players = el("div", { className: "kma-players", hidden: true }, ...this.#playerBoxes());

    const button = (name, icon, label, type = "button") => el("button", { type, className: `kma-${name}` }, el("i", { className: icon }), label && ` ${label}`);
    f.delete = button("delete", "fa-solid fa-trash", "");
    f.delete.dataset.tooltip = game.i18n.localize("KMA.Preset.Delete");
    f.delete.ariaLabel = game.i18n.localize("KMA.Preset.Delete");
    f.save = button("save", "fa-solid fa-floppy-disk", L("Save"));
    f.reset = button("reset", "fa-solid fa-rotate-left", L("Reset"));
    f.previewButton = button("preview", "fa-solid fa-eye", L("Preview"));

    const form = el("form", { className: "kma-form standard-form", autocomplete: "off" },
      group(L("Style"), [f.style]),
      group(L("Preset"), [f.preset, f.delete]),
      group(L("Name"), [f.name], f.warning),
      el("fieldset", {}, el("legend", { textContent: L("Lines") }),
        f.aboveGroup = group(L("Above"), [f.above]),
        group(L("Text"), [f.text]),
        f.belowGroup = group(L("Below"), [f.below]),
        el("div", { className: "kma-text-buttons" }, f.save, f.reset)),
      group(L("Audience"), [f.audience]),
      f.players,
      group(L("Chat"), [f.chat]),
      el("footer", { className: "form-footer" },
        f.previewButton,
        button("announce", "fa-solid fa-bullhorn", L("Announce"), "submit")));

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

    this.#showStyle();
    this.#listPresets();
    this.useSelectedToken();
    return form;
  }

  _replaceHTML(result, content) {
    content.replaceChildren(result);
  }

  async _onFirstRender(context, options) {
    await super._onFirstRender(context, options);
    this.#focusNext();
  }

  /** Take the name from the selected token, if exactly one is selected. */
  useSelectedToken() {
    const token = selectedToken();
    if (!token) return;
    this.#hiddenName = isNameHidden(token) ? token.name : null;
    this.#fields.name.value = token.name;
    this.#nameTyped();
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
  }

  /** Whether the main text is still the preset's, with or without a name filled in. */
  #isPresetText() {
    const { value } = this.#fields.text;
    return !value.trim() || value === this.#applied.text || nameIn(this.#preset.text, value) !== null;
  }

  /** List the presets of the current type and switch to its first, keeping any lines the GM wrote. */
  #listPresets() {
    const f = this.#fields, style = f.style.value, saved = savedPresets(style);
    const options = presets => presets.map(preset => new Option(preset.label, preset.id));
    f.preset.replaceChildren(el("optgroup", { label: L("ReadyMade") }, ...options(readyMadePresets(style))));
    if (saved.length) f.preset.append(el("optgroup", { label: L("Mine") }, ...options(saved)));

    const own = this.#preset ? LINES.filter(key => (key === "text" ? !this.#isPresetText() : f[key].value !== this.#applied[key])).map(key => [key, f[key].value]) : [];
    this.#usePreset(f.preset.value);
    this.#apply();
    for (const [key, value] of own) f[key].value = value;
    this.#update();
  }

  #usePreset(id) {
    const f = this.#fields, style = f.style.value, saved = savedPresets(style).find(preset => preset.id === id);
    this.#preset = saved ?? readyMadePresets(style).find(preset => preset.id === id);
    f.preset.value = id;
    f.delete.hidden = !saved;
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

  async #save() {
    const f = this.#fields, style = f.style.value, current = this.#preset, isMine = !f.delete.hidden, name = f.name.value.trim();
    const typed = Object.fromEntries(LINES.map(key => [key, key === "text" || STYLES[style][key] ? f[key].value : ""]));
    const withSlot = Object.fromEntries(LINES.map(key => [key, toTemplate(typed[key], current[key], name)]));
    if (!withSlot.text) return this.#warnUnfinished();
    const canChoose = !!name && LINES.some(key => usesName(withSlot[key]));
    const suggestion = isMine ? current.label : labelFor(withSlot);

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
    if (!label || (label === suggestion && !isMine)) label = labelFor(lines); // the suggestion assumed a slot
    const preset = await savePreset(style, { label, ...lines });
    ui.notifications.info(game.i18n.format("KMA.Preset.Saved", { label }));
    if (f.style.value !== style) return; // the GM moved on to another type while the dialog was open
    this.#listPresets();
    this.#usePreset(preset.id);
    this.#apply();
  }

  async #delete() {
    const style = this.#fields.style.value, { id, label } = this.#preset;
    const sure = await DialogV2.confirm({
      window: { title: "KMA.Preset.Delete", icon: "fa-solid fa-trash" },
      content: el("div", {}, el("p", { textContent: game.i18n.format("KMA.Preset.DeleteConfirm", { label }) }))
    });
    if (!sure) return;
    await deletePreset(style, id);
    if (this.#fields.style.value === style) this.#listPresets();
  }

  /* ---------- Sending ---------- */

  #warnUnfinished() {
    ui.notifications.warn(L("Unfinished"));
    this.#focusNext();
  }

  #submit(action) {
    const f = this.#fields;
    const announcement = clean({ style: f.style.value, above: f.above.value, text: f.text.value, below: f.below.value });
    const template = this.#preset.text, isNameMissing = usesName(template) && f.text.value.trim() === fill(template, "").trim();
    const unfinished = !announcement || isNameMissing || LINES.some(key => usesName(announcement[key]));
    if (unfinished) return this.#warnUnfinished();
    if (action === "preview") return this.#preview(announcement);

    const users = f.audience.value === "chosen" ? [...f.players.querySelectorAll("input:checked")].map(box => box.value) : undefined;
    if (users && !users.length) return ui.notifications.warn(L("NeedsPlayers"));
    this.#announce({ ...announcement, users, chat: f.chat.checked });
    this.close();
  }
}
