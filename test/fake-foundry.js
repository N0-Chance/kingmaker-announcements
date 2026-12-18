// Just enough of Foundry v14 to run the module in a plain web page. Behaviour copied from Foundry's client source.
// Everything the module does to Foundry is recorded in `globalThis.seen`.
const params = new URLSearchParams(location.search);
const lang = await (await fetch("../lang/en.json")).json();
const version = params.get("version") ?? (await (await fetch("../module.json")).json()).version;

const hooks = {};
globalThis.Hooks = { once: (name, fn) => (hooks[name] ??= []).push(fn), on: (name, fn) => (hooks[name] ??= []).push(fn) };
globalThis.fire = name => (hooks[name] ?? []).forEach(fn => fn());
globalThis.seen = { queries: [], sounds: [], preloads: [], chat: [], macros: [], notices: [] };
globalThis.CONFIG = { queries: {} };

const user = (id, name, isGM, active = true) => ({
  id, name, isGM, active,
  async query(query, data, options) {
    seen.queries.push({ to: id, query, data, options });
    if (globalThis.deaf?.includes(id)) throw new Error("timed out");
    return true;
  }
});
const people = [user("gm", "Chance", true), user("p1", "Alice", false), user("p2", "Bob", false), user("p3", "Cleo", false, false)];
const users = { contents: people, filter: fn => people.filter(fn), get: id => people.find(u => u.id === id), activeGM: people[0] };

const values = { "core.photosensitiveMode": params.has("calm") };
const registered = {};
const modules = new Map([["kingmaker-announcements", { version, active: true }]]);
if (params.has("rpg")) modules.set("pf2e-rpg-numbers", { active: true });
const localize = key => key.split(".").reduce((node, part) => node?.[part], lang) ?? key;

globalThis.game = {
  user: users.get(params.get("as") ?? "gm"), users, modules, registered,
  settings: {
    register: (ns, key, config) => { registered[key] = config; values[`${ns}.${key}`] ??= config.default; },
    get: (ns, key) => { if (!(`${ns}.${key}` in values)) throw new Error(`unregistered setting ${key}`); return values[`${ns}.${key}`]; },
    set: async (ns, key, value) => { values[`${ns}.${key}`] = value; registered[key]?.onChange?.(value); }
  },
  i18n: { localize, format: (key, data) => localize(key).replace(/\{(\w+)\}/g, (_, k) => data[k]) },
  audio: { locked: params.has("locked") },
  pf2e: { settings: { tokens: { nameVisibility: true } } }
};
globalThis.canvas = { tokens: { controlled: [] } };
const notice = kind => message => { seen.notices.push({ kind, message }); };
globalThis.ui = { notifications: { info: notice("info"), warn: notice("warn"), error: notice("error") } };
globalThis.ChatMessage = { create: async data => { seen.chat.push(data); } };
globalThis.Macro = { create: async data => { seen.macros.push(data); } };

const instances = new Map();
class ApplicationV2 {
  constructor(options = {}) { this.options = { ...this.constructor.DEFAULT_OPTIONS, ...options }; this.id = this.options.id; }
  async render() {
    const { classes, window: frame, position } = this.options;
    this.element = document.createElement("div");
    this.element.id = this.id;
    this.element.className = ["application", ...classes].join(" ");
    this.element.style.cssText = `position:absolute;left:380px;top:90px;width:${position.width}px;z-index:100`;
    this.element.innerHTML = `<header class="window-header"><i class="window-icon fa-fw ${frame.icon}"></i><h1 class="window-title"></h1></header><section class="window-content"></section>`;
    this.element.querySelector("h1").textContent = localize(frame.title);
    document.body.append(this.element);
    this._replaceHTML(await this._renderHTML({}, {}), this.element.querySelector("section"), {});
    instances.set(this.id, this);
    await this._onFirstRender({}, {});
    return this;
  }
  async _onFirstRender() {}
  bringToFront() { seen.toFront = true; }
  async close() { this.element.remove(); instances.delete(this.id); }
}
globalThis.foundry = {
  applications: { api: { ApplicationV2 }, instances },
  audio: { AudioHelper: { play: (data, push) => { seen.sounds.push({ ...data, push }); }, preloadSound: async src => { seen.preloads.push(src); } } }
};
