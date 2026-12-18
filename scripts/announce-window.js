import { MODULE_ID, STYLES } from "./styles.js";
import { MAX_LENGTH, clean, fill } from "./announcement.js";

const { ApplicationV2 } = foundry.applications.api;
const L = key => game.i18n.localize(`KMA.Window.${key}`);

function el(tag, properties = {}, ...children) {
  const node = Object.assign(document.createElement(tag), properties);
  node.append(...children);
  return node;
}

function group(label, field, hint) {
  const node = el("div", { className: "form-group" }, el("label", { textContent: label, htmlFor: field.id }), el("div", { className: "form-fields" }, field));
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
  #edited = new Set(); // which of text, above and below the GM has typed in, and so must not be refilled

  constructor({ announce, preview, ...options }) {
    super(options);
    this.#announce = announce;
    this.#preview = preview;
  }

  async _renderHTML() {
    const id = name => `${this.id}-${name}`;
    const f = this.#fields = {
      style: el("select", { id: id("style"), name: "style" }, ...Object.keys(STYLES).map(key => new Option(game.i18n.localize(`KMA.Style.${key}`), key))),
      wording: el("select", { id: id("wording"), name: "wording" }),
      name: el("input", { id: id("name"), name: "name", type: "text", maxLength: MAX_LENGTH, autofocus: true, autocomplete: "off" }),
      above: el("input", { id: id("above"), name: "above", type: "text", maxLength: MAX_LENGTH, autocomplete: "off", placeholder: L("AboveExample") }),
      text: el("textarea", { id: id("text"), name: "text", rows: 2, maxLength: MAX_LENGTH }),
      below: el("input", { id: id("below"), name: "below", type: "text", maxLength: MAX_LENGTH, autocomplete: "off", placeholder: L("BelowExample") }),
      audience: el("select", { id: id("audience"), name: "audience" }, new Option(L("Everyone"), "everyone"), new Option(L("Chosen"), "chosen")),
      chat: el("input", { id: id("chat"), name: "chat", type: "checkbox" })
    };
    f.warning = el("p", { className: "hint kma-warning", hidden: true });
    f.players = el("div", { className: "kma-players", hidden: true }, ...this.#playerBoxes());

    const button = (action, icon, label, type = "button") => {
      const node = el("button", { type, className: `kma-${action}` }, el("i", { className: icon }), ` ${label}`);
      node.dataset.kmaAction = action;
      return node;
    };

    const form = el("form", { className: "kma-form standard-form", autocomplete: "off" },
      group(L("Style"), f.style),
      group(L("Wording"), f.wording),
      group(L("Name"), f.name, f.warning),
      el("fieldset", {}, el("legend", { textContent: L("Lines") }),
        f.aboveGroup = group(L("Above"), f.above),
        group(L("Text"), f.text),
        f.belowGroup = group(L("Below"), f.below),
        f.reset = button("reset", "fa-solid fa-rotate-left", L("Reset"))),
      group(L("Audience"), f.audience),
      f.players,
      group(L("Chat"), f.chat),
      el("footer", { className: "form-footer" },
        button("preview", "fa-solid fa-eye", L("Preview")),
        button("announce", "fa-solid fa-bullhorn", L("Announce"), "submit")));

    f.style.addEventListener("change", () => this.#styleChanged());
    f.wording.addEventListener("change", () => { this.#edited.clear(); this.#refill(); });
    f.name.addEventListener("input", () => { this.#warnHidden(null); this.#refill(); });
    for (const key of ["above", "text", "below"]) {
      f[key].addEventListener("input", () => {
        // emptying the main text asks for the prefill back; emptying an optional line means "no line"
        if (key === "text" && !f.text.value.trim()) this.#edited.delete(key);
        else this.#edited.add(key);
        f.reset.disabled = !this.#edited.size;
      });
    }
    f.audience.addEventListener("change", () => { f.players.hidden = f.audience.value !== "chosen"; });
    f.reset.addEventListener("click", () => { this.#edited.clear(); this.#refill(); });
    form.querySelector(".kma-preview").addEventListener("click", () => this.#submit("preview"));
    form.addEventListener("submit", event => { event.preventDefault(); this.#submit("announce"); });

    this.#styleChanged();
    this.useSelectedToken();
    return form;
  }

  _replaceHTML(result, content) {
    content.replaceChildren(result);
  }

  async _onFirstRender(context, options) {
    await super._onFirstRender(context, options);
    this.#fields.name.focus();
  }

  /** Take the name from the selected token, if exactly one is selected. */
  useSelectedToken() {
    const token = selectedToken();
    if (!token) return;
    this.#fields.name.value = token.name;
    this.#warnHidden(isNameHidden(token) ? token : null);
    this.#refill();
  }

  #playerBoxes() {
    const players = game.users.filter(user => !user.isGM);
    if (!players.length) return [el("p", { className: "hint", textContent: L("NoPlayers") })];
    return players.map(user => el("label", { className: "checkbox" },
      el("input", { type: "checkbox", name: "user", value: user.id, disabled: !user.active }),
      ` ${user.name}${user.active ? "" : ` (${L("Offline")})`}`));
  }

  #warnHidden(token) {
    this.#fields.warning.hidden = !token;
    this.#fields.warning.textContent = token ? game.i18n.format("KMA.Window.HiddenName", { name: token.name }) : "";
  }

  #styleChanged() {
    const f = this.#fields, style = STYLES[f.style.value];
    f.wording.replaceChildren(...style.wordings.map((wording, i) => new Option(fill(wording.text, "…"), i)));
    f.wording.disabled = style.wordings.length < 2;
    f.aboveGroup.hidden = !style.above;
    f.belowGroup.hidden = !style.below;
    f.chat.checked = style.chat;
    this.#refill();
  }

  /** Prefill every line the GM hasn't typed in. */
  #refill() {
    const f = this.#fields, wording = STYLES[f.style.value].wordings[f.wording.value];
    for (const key of ["above", "text", "below"]) if (!this.#edited.has(key)) f[key].value = fill(wording[key], f.name.value);
    f.reset.disabled = !this.#edited.size;
  }

  #submit(action) {
    const f = this.#fields;
    const needsName = !this.#edited.has("text") && STYLES[f.style.value].wordings[f.wording.value].text.includes("{name}") && !f.name.value.trim();
    if (needsName) {
      ui.notifications.warn(L("NeedsName"));
      f.name.focus();
      return;
    }
    const announcement = clean({ style: f.style.value, above: f.above.value, text: f.text.value, below: f.below.value });
    if (!announcement) return;
    if (action === "preview") return this.#preview(announcement);

    const users = f.audience.value === "chosen" ? [...f.players.querySelectorAll("input:checked")].map(box => box.value) : undefined;
    if (users && !users.length) return ui.notifications.warn(L("NeedsPlayers"));
    this.#announce({ ...announcement, users, chat: f.chat.checked });
    this.close();
  }
}
