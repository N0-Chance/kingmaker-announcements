// Just enough of Foundry v14 to run the module in a plain web page. Behaviour copied from Foundry's client source.
// Everything the module does to Foundry is recorded in `globalThis.seen`.
const params = new URLSearchParams(location.search);
const lang = await (await fetch("../lang/en.json")).json();
const version = params.get("version") ?? (await (await fetch("../module.json")).json()).version;

const hooks = {};
globalThis.Hooks = {
  once: (name, fn) => (hooks[name] ??= []).push(fn),
  on: (name, fn) => { (hooks[name] ??= []).push(fn); return fn; },
  off: (name, fn) => { hooks[name] = hooks[name].filter(other => other !== fn); }
};
globalThis.fire = (name, ...args) => (hooks[name] ?? []).forEach(fn => fn(...args));
globalThis.listening = name => hooks[name]?.length ?? 0;
globalThis.seen = { queries: [], sounds: [], preloads: [], chat: [], macros: [], notices: [] };
globalThis.CONFIG = { queries: {} };

const flagsOf = flags => ({ flags, getFlag(ns, key) { return this.flags[ns]?.[key]; } });
const user = (id, name, isGM, active = true) => ({
  id, name, isGM, active, ...flagsOf({}),
  async update(changes) {
    for (const [path, value] of Object.entries(changes)) {
      const keys = path.split("."), last = keys.pop();
      keys.reduce((node, key) => node[key] ??= {}, this)[last] = value;
    }
  },
  async query(query, data, options) {
    seen.queries.push({ to: id, query, data, options });
    if (globalThis.deaf?.includes(id)) throw new Error("timed out");
    return true;
  }
});
const people = [user("gm", "Chance", true), user("p1", "Alice", false), user("p2", "Bob", false), user("p3", "Cleo", false, false)];
const users = { contents: people, filter: fn => people.filter(fn), get: id => people.find(u => u.id === id), activeGM: people[0] };

const values = { "core.globalInterfaceVolume": Number(params.get("slider") ?? 1), "core.photosensitiveMode": params.has("calm"), ...JSON.parse(params.get("saved") ?? "{}") };
const registered = {}, menus = {};
const modules = new Map([["kingmaker-announcements", { version, active: true }]]);
if (params.has("rpg")) modules.set("pf2e-rpg-numbers", { active: true });
const localize = key => key.split(".").reduce((node, part) => node?.[part], lang) ?? key;

globalThis.game = {
  user: users.get(params.get("as") ?? "gm"), users, modules, registered, menus,
  settings: {
    register: (ns, key, config) => { registered[key] = config; values[`${ns}.${key}`] ??= config.default; },
    registerMenu: (ns, key, config) => { menus[key] = config; },
    get: (ns, key) => { if (!(`${ns}.${key}` in values)) throw new Error(`unregistered setting ${key}`); return values[`${ns}.${key}`]; },
    set: async (ns, key, value) => { values[`${ns}.${key}`] = value; registered[key]?.onChange?.(value); }
  },
  i18n: { localize, format: (key, data) => localize(key).replace(/\{(\w+)\}/g, (_, k) => data[k]) },
  audio: {
    locked: params.has("locked"), unlock: new Promise(resolve => { globalThis.unlockAudio = () => { game.audio.locked = false; resolve(); }; }), globalMute: params.has("muted"),
    interface: {
      currentTime: 0, destination: "speakers",
      createGain: () => ({ gain: { value: null, setValueAtTime(value) { this.value = value; } }, connect(to) { this.to = to; }, disconnect() { this.to = null; } })
    }
  },
  pf2e: { settings: { tokens: { nameVisibility: true } } }
};
globalThis.canvas = { tokens: { controlled: [] }, scene: null };
globalThis.makeScene = (id, onLoad, more = {}) => ({ id, name: `Scene ${id}`, active: true, ...flagsOf({ "kingmaker-announcements": { onLoad } }), ...more });
/** What Foundry does when a browser shows a scene, shows it again, or changes level. */
globalThis.enter = scene => { canvas.scene = scene; fire("canvasInit"); fire("canvasReady"); };
/** Open a scene's settings: only the tab that matters here. `save` does what Save Changes does to the form. */
globalThis.openSceneConfig = scene => {
  const app = Object.assign(new EventTarget(), { id: `SceneConfig-${scene.id}`, document: scene, element: document.createElement("form") });
  app.element.className = "application scene-config standard-form";
  app.element.style.cssText = "position:absolute;left:380px;top:90px;width:600px;z-index:90;padding:1rem;background:#15131a";
  app.draw = () => { app.element.innerHTML = '<div class="tab active standard-form" data-tab="misc" style="display:flex;flex-direction:column;gap:1rem"></div>'; fire("renderSceneConfig", app, app.element); };
  app.save = () => {
    const field = app.element.querySelector("[name]");
    if (app.element.querySelectorAll("[name]").length !== 1 || field.dataset.dtype !== "JSON") throw new Error("only one field may be saved");
    const [, ns, key] = field.name.split(".");
    scene.flags[ns][key] = JSON.parse(field.value);
    app.element.remove(); app.dispatchEvent(new Event("close"));
  };
  document.body.append(app.element);
  app.draw();
  return app;
};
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
  _onClose() {}
  async close() { this.element.remove(); instances.delete(this.id); this._onClose({}); }
}

// Like Foundry's: the content is turned into a string, and the answer is the form's values, or null when dismissed
class DialogV2 {
  static #show({ window: frame, content }, buttons) {
    if (content.tagName !== "DIV" || content.attributes.length) throw new Error("content must be a plain div");
    return new Promise(resolve => {
      const dialog = document.createElement("div");
      dialog.className = "application dialog";
      dialog.style.cssText = "position:absolute;left:420px;top:200px;width:480px;z-index:200";
      dialog.innerHTML = `<header class="window-header"><h1 class="window-title">${localize(frame.title)}</h1></header><section class="window-content"><form class="dialog-form standard-form"><div class="dialog-content standard-form">${content.innerHTML}</div><footer class="form-footer"></footer></form></section>`;
      for (const [action, label, result] of buttons) {
        const button = document.createElement("button");
        button.type = "button"; button.dataset.action = action; button.textContent = localize(label);
        button.onclick = () => { const value = result(dialog.querySelector("form")); dialog.remove(); resolve(value); };
        dialog.querySelector("footer").append(button);
      }
      document.body.append(dialog);
    });
  }
  static input({ ok, ...config }) {
    const read = form => Object.fromEntries([...form.elements].filter(e => e.name).map(e => [e.name, e.type === "checkbox" ? e.checked : e.value]));
    return this.#show(config, [["ok", ok.label, read], ["close", "Close", () => null]]);
  }
  static confirm(config) {
    return this.#show(config, [["yes", "Yes", () => true], ["no", "No", () => false]]);
  }
}
globalThis.foundry = {
  utils: { randomID: () => Math.random().toString(36).slice(2, 18).padEnd(16, "0") },
  applications: {
    api: { ApplicationV2, DialogV2 }, instances,
    elements: {
      HTMLFilePickerElement: { create: ({ name, value }) => { const node = Object.assign(document.createElement("input"), { name }); node.setAttribute("value", value); return node; } },
      HTMLRangePickerElement: class { constructor({ value, min, max, step }) { return Object.assign(document.createElement("input"), { type: "range", min, max, step, value }); } }
    }
  },
  audio: { Sound: class extends EventTarget {
    constructor(src, { context }) { super(); Object.assign(this, { src, context, channel: "own", stopped: false }); }
    async load() { if (this.src.includes("missing")) throw new Error("no such file"); }
    async play({ volume }) { this.volume = volume; seen.sounds.push(this); }
    stop() { this.stopped = true; this.dispatchEvent(new Event("stop")); }
  }, AudioHelper: { inputToVolume: value => value ** 1.5, play: async (data, push) => { const sound = { ...data, push, stopped: false }; seen.sounds.push(sound); return { stop: () => { sound.stopped = true; } }; }, preloadSound: async src => { seen.preloads.push(src); } } }
};
