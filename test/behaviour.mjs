// Checks what the module does, against a stand-in for Foundry (test/fake-foundry.js), in real browsers.
// Run with: node test/behaviour.mjs [folder for pictures of the window]
import { readdir } from "node:fs/promises";
import path from "node:path";
import { browsers, check, finish, newPage, visit } from "./harness.mjs";

const pictures = process.argv[2];
const CSS = process.env.FOUNDRY_CSS ? "foundryCss&" : "";
const soundFiles = (await readdir(path.join(import.meta.dirname, "../sounds"))).sort();
const own = id => `modules/kingmaker-announcements/sounds/${id}.ogg`, RPG = "modules/pf2e-rpg-numbers/resources/sounds/";
const settings = values => encodeURIComponent(JSON.stringify(Object.fromEntries(Object.entries(values).map(([key, value]) => [`kingmaker-announcements.${key}`, value]))));
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);

async function run(browser, name) {
  // Each test gets a freshly loaded page. A few pages share the list: opening one for each test at once chokes the browser.
  const waiting = [];
  const test = (label, query, fn, verify) => { waiting.push({ label, query, fn, verify }); };
  const worker = async () => {
    const page = await newPage(browser);
    for (let next; (next = waiting.shift());) {
      await visit(page, next.query);
      const got = await page.evaluate(next.fn);
      check(`${name}: ${next.label}`, next.verify(got), got);
    }
    await page.close();
  };

  [
    // --- sending
    test("goes to every other active user, and shows here too", "", async () => {
      await api.announce({ style: "banner", text: "Hello", chat: false });
      await onScreen();
      return { to: seen.queries.map(q => q.to), here: !!document.querySelector(".kma-banner"), data: seen.queries[0].data };
    }, r => eq(r.to, ["p1", "p2"]) && r.here && eq(r.data, { style: "banner", text: "Hello", above: "", below: "", sound: "standard", soundFile: "", insist: false })),

    test("goes only to the chosen players, by ID or name", "", async () => {
      await api.announce({ style: "remember", text: "Psst", users: ["Bob"], chat: true });
      return { to: seen.queries.map(q => q.to), whisper: seen.chat[0].whisper };
    }, r => eq(r.to, ["p2"]) && eq(r.whisper, ["gm", "p2"])),

    test("says who may have missed it", "", async () => {
      globalThis.deaf = ["p2"];
      await api.announce({ style: "dire", text: "Doom" });
      return seen.notices;
    }, r => r.length === 2 && r[1].kind === "warn" && r[1].message.includes("Bob") && !r[1].message.includes("Alice")),

    test("a player can't announce or open the window", "as=p1", async () => {
      await api.announce({ style: "dire", text: "Doom" }); api.open();
      return { sent: seen.queries.length, warned: seen.notices.length, window: !!document.querySelector(".kma-window"), macros: seen.macros.length };
    }, r => r.sent === 0 && r.warned === 2 && !r.window && r.macros === 0),

    // --- receiving
    test("ignores an announcement from a non-GM, or from nobody", "as=p1", async () => {
      const receive = CONFIG.queries["kingmaker-announcements.show"], tries = [];
      for (const context of [{ user: game.users.get("p2") }, {}, undefined]) {
        try { receive({ style: "dire", text: "Fake", user: { isGM: true } }, context); tries.push("shown"); } catch { tries.push("refused"); }
      }
      await new Promise(r => setTimeout(r, 100));
      return { tries, shown: !!document.querySelector(".kma") };
    }, r => eq(r.tries, ["refused", "refused", "refused"]) && !r.shown),

    test("shows one from the GM and replies straight away", "as=p1", async () => {
      const start = performance.now();
      const reply = await CONFIG.queries["kingmaker-announcements.show"]({ style: "place", text: "Oleg's", below: "Trading Post" }, { user: game.users.get("gm") });
      const took = performance.now() - start;
      while (!document.querySelector(".kma-place")) await new Promise(r => setTimeout(r, 10));
      return { reply, took, lines: [...document.querySelectorAll(".kma-text, .kma-line")].map(n => n.textContent) };
    }, r => r.reply === true && r.took < 200 && eq(r.lines, ["Oleg's", "Trading Post"])),

    test("rejects malformed data, trims long text, drops lines the style lacks", "", () => {
      const { clean } = logic;
      return {
        bad: [null, 5, {}, { style: "nope", text: "x" }, { style: "constructor", text: "x" }, { style: "dire", text: "  " }, { style: "dire", text: { a: 1 } }].map(clean),
        length: clean({ style: "dire", text: "x".repeat(5000) }).text.length,
        lines: ["banner", "dire", "place", "rememberGood", "remember"].map(style => { const { above, below } = clean({ style, text: "t", above: "a", below: "b" }); return above + below; }),
        dire: clean({ style: "dire", text: " a  b ", extra: 1 })
      };
    }, r => r.bad.every(x => x === null) && r.length === 200 && eq(r.lines, ["ab", "ab", "ab", "", ""]) && eq(r.dire, { style: "dire", text: "a b", above: "", below: "", sound: "standard", soundFile: "", insist: false })),

    test("turns typed text into a preset's text", "", () => {
      const t = logic.toTemplate, joined = "{name} has joined the Kingdom";
      return [
        t("Oleg has joined the Kingdom", joined, "Oleg"), t("Oleg owes you one", joined, "Oleg"), t(" owes you one", joined, ""),
        t("Beware {name}!", joined, ""), t("Duchy Level ", "Kingdom Level {name}", ""), t("Unrest grows ", "Unrest grows in the Kingdom", ""),
        t("", "{name}", ""), t("", joined, ""), t("A $& B", joined, "A")
      ];
    }, r => eq(r, ["{name} has joined the Kingdom", "{name} owes you one", "{name} owes you one", "Beware {name}!", "Duchy Level {name}", "Unrest grows", "{name}", "", "{name} $& B"])),

    // --- on screen
    test("queue plays in order, one at a time, and clears up", "", async () => {
      const order = [], count = [];
      const go = text => overlay.enqueue({ style: "remember", text }, { speed: 0.1, onStart: () => { order.push(text); count.push(document.querySelectorAll(".kma").length); } });
      go("first"); go("second"); await go("third");
      return { order, count, left: document.querySelectorAll(".kma").length };
    }, r => eq(r.order, ["first", "second", "third"]) && eq(r.count, [1, 1, 1]) && r.left === 0),

    test("photosensitive mode only fades, and HTML stays text", "calm", async () => {
      overlay.enqueue({ style: "banner", text: "<b>Calm</b>", above: "<img src=x>" });
      while (!document.querySelector(".kma")) await new Promise(r => setTimeout(r, 10));
      return { motion: [...new Set(document.getAnimations().map(a => a.animationName))], tags: document.querySelectorAll(".kma b, .kma img").length, text: document.querySelector(".kma-text").textContent };
    }, r => eq(r.motion, ["kma-fade"]) && r.tags === 0 && r.text === "<b>Calm</b>"),

    // --- sound
    ...[
      ["Dire News' own sound without RPG Numbers", "", {}, "dire", own("dire")],
      ["RPG Numbers' sound for Dire News when that is active", "rpg", {}, "dire", RPG + "eldenRingDeath.ogg"],
      ["the module's own victory even then", "rpg", {}, "banner", own("victory")],
      ["the sound the GM chose", "rpg", { direChoice: "doom-horn" }, "dire", own("doom-horn")],
      ["a chosen RPG Numbers sound", "rpg", { bannerChoice: "rpg-victory" }, "banner", RPG + "eldenRingVictoryReverb.ogg"],
      ["the standard sound if RPG Numbers has since gone", "", { bannerChoice: "rpg-victory" }, "banner", own("victory")],
      ["the standard sound for a choice that doesn't exist", "", { placeChoice: "../../evil" }, "place", own("place-2")],
      ["the GM's own file", "rpg", { direChoice: "custom", direSound: "worlds/mine.ogg" }, "dire", "worlds/mine.ogg"],
      ["the standard sound if their own file was never given", "", { rememberChoice: "custom" }, "remember", own("remember")],
      ["a warm sound for Remembered (Positive)", "", {}, "rememberGood", own("warm-note")],
      ["an uneasy one for Remembered (Negative)", "", {}, "remember", own("remember")],
      ["nothing while the browser's audio is locked", "locked", {}, "dire", undefined]
    ].map(([label, query, saved, style, want]) => test(`plays ${label}`, `${query}&style=${style}&saved=${settings({ soundsMigrated: true, ...saved })}`, async () => {
      await api.announce({ style: new URLSearchParams(location.search).get("style"), text: "Hello" });
      await onScreen();
      return seen.sounds;
    }, r => r[0]?.src === want && (!want || (r.length === 1 && r[0].push === false && r[0].channel === "interface")))),

    ...[
      ["a typed path to one of the module's sounds", "", { placeSound: own("place-2") }, { placeChoice: "place-2", placeSound: "" }],
      ["a typed path to an RPG Numbers sound", "rpg", { bannerSound: RPG + "eldenRingVictoryReverb.ogg" }, { bannerChoice: "rpg-victory", bannerSound: "" }],
      ["the GM's own file", "", { rememberSound: "worlds/mine.ogg" }, { rememberChoice: "custom", rememberSound: "worlds/mine.ogg" }],
      ["RPG Numbers' sounds being turned off", "rpg", { useRpgNumbers: false }, { direChoice: "dire", bannerChoice: "standard" }],
      ["nothing when nothing was changed", "rpg", {}, { direChoice: "standard", bannerChoice: "standard", placeChoice: "standard", rememberChoice: "standard" }],
      ["nothing a second time", "", { soundsMigrated: true, placeSound: "worlds/mine.ogg" }, { placeChoice: "standard" }]
    ].map(([label, query, saved, want]) => test(`carries over from 0.3.0: ${label}`, `${query}&want=${encodeURIComponent(JSON.stringify(Object.keys(want)))}&saved=${settings(saved)}`, async () => {
      await new Promise(r => setTimeout(r, 50));
      return Object.fromEntries(JSON.parse(new URLSearchParams(location.search).get("want")).map(key => [key, game.settings.get("kingmaker-announcements", key)]));
    }, r => eq(r, want))),

    test("leaves the carrying over to the GM", `as=p1&saved=${settings({ placeSound: "worlds/mine.ogg" })}`, async () => {
      await new Promise(r => setTimeout(r, 50));
      return game.settings.get("kingmaker-announcements", "placeChoice");
    }, r => r === "standard"),

    test("every sound on offer has a file and a name, and every file is on offer", "", async () => {
      const ids = Object.values(sounds.availableSounds()).flat(), problems = [];
      for (const id of ids) {
        const src = sounds.soundFile("banner", id, ""), file = await fetch(src.replace("modules/kingmaker-announcements", ".."));
        if (!file.ok) problems.push(src);
        if (game.i18n.localize(`KMA.Sounds.Names.${id}`).startsWith("KMA.")) problems.push(id);
      }
      return { ids, problems };
    }, r => !r.problems.length && eq(r.ids.map(id => `${id}.ogg`).sort(), soundFiles)),

    ...[
      ["its own sound", "", { sound: "war-horns" }, own("war-horns")],
      ["its own file", "", { sound: "custom", soundFile: "worlds/mine.ogg" }, "worlds/mine.ogg"],
      ["the type's default without one", "", {}, own("doom-horn")],
      ["the type's default for an unknown sound", "", { sound: "nope" }, own("doom-horn")],
      ["the type's default for a sound whose module is off", "", { sound: "rpg-death" }, own("doom-horn")],
      ["the type's default for no file", "", { sound: "custom" }, own("doom-horn")]
    ].map(([label, query, extra, want]) => test(`a player hears an announcement with ${label}`, `${query}as=p1&extra=${encodeURIComponent(JSON.stringify(extra))}&saved=${settings({ soundsMigrated: true, bannerChoice: "doom-horn", bannerVolume: 40 })}`, async () => {
      const extra = JSON.parse(new URLSearchParams(location.search).get("extra"));
      CONFIG.queries["kingmaker-announcements.show"]({ style: "banner", text: "Hello", ...extra }, { user: game.users.get("gm") });
      await onScreen();
      return seen.sounds.map(s => [s.src, s.volume]);
    }, r => eq(r, [[want, 0.4]]))),

    // slider is a player's Interface volume as Foundry stores it; 0.5 ** 1.5 is what its slider gives at 50%
    ...[
      ["as their own slider says, with no minimum", "slider=0.01", {}, false, null],
      ["at the minimum, if their slider is lower", "slider=0.01", { minimumLoudness: 50 }, false, 0.5 ** 1.5],
      ["at their own level, if that is higher", "slider=0.9", { minimumLoudness: 50 }, false, 0.9],
      ["not at all at zero", "slider=0", { minimumLoudness: 50 }, true, 0],
      ["not at all with Foundry muted", "slider=0.5&muted", { minimumLoudness: 50 }, true, 0],
      ["louder when marked to make sure", "slider=0.01", {}, true, 0.5 ** 1.5],
      ["at the higher of the two minimums", "slider=0.01", { minimumLoudness: 80, insistLoudness: 30 }, true, 0.8 ** 1.5]
    ].map(([label, query, saved, insist, want]) => test(`a player hears it ${label}`, `as=p1&${query}&insist=${insist}&saved=${settings({ soundsMigrated: true, ...saved })}`, async () => {
      const insist = new URLSearchParams(location.search).get("insist") === "true";
      CONFIG.queries["kingmaker-announcements.show"]({ style: "remember", text: "Hello", insist }, { user: game.users.get("gm") });
      await onScreen();
      const [sound] = seen.sounds;
      return { volume: sound.volume, channel: sound.channel, level: sound.destination?.gain.value ?? null };
    }, r => r.volume === 0.7 && r.channel === (want === null ? "interface" : "own") && (want === null ? r.level === null : Math.abs(r.level - want) < 1e-9))),

    test("a minimum follows the slider while it plays, never above full, and lets go afterward", `as=p1&slider=0.01&saved=${settings({ minimumLoudness: 50 })}`, async () => {
      const before = listening("globalInterfaceVolumeChanged");
      CONFIG.queries["kingmaker-announcements.show"]({ style: "banner", text: "Hello" }, { user: game.users.get("gm") });
      await onScreen();
      const [sound] = seen.sounds, levels = [], control = sound.destination;
      for (const own of [1, 0.2, 0, 0.6]) { fire("globalInterfaceVolumeChanged", own); levels.push(control.gain.value); }
      const during = listening("globalInterfaceVolumeChanged");
      sound.dispatchEvent(new Event("end"));
      return { levels, hooks: [before, during, listening("globalInterfaceVolumeChanged")], connected: control.to };
    }, r => eq(r.levels, [1, 0.5 ** 1.5, 0, 0.6]) && eq(r.hooks, [0, 1, 0]) && r.connected === null),

    test("a file that won't load doesn't stop the announcement or leave anything behind", `as=p1&saved=${settings({ minimumLoudness: 50 })}`, async () => {
      CONFIG.queries["kingmaker-announcements.show"]({ style: "banner", text: "Hello", sound: "custom", soundFile: "missing.ogg" }, { user: game.users.get("gm") });
      await onScreen();
      return { shown: !!document.querySelector(".kma"), sounds: seen.sounds.length, hooks: listening("globalInterfaceVolumeChanged") };
    }, r => r.shown && r.sounds === 0 && r.hooks === 0),

    test("sends the sound along", "", async () => {
      await api.announce({ style: "banner", text: "Hello", sound: "lute" });
      return seen.queries[0].data.sound;
    }, r => r === "lute"),

    test("loads the sounds of saved presets ahead of time, and copes with presets from before they had any", `saved=${settings({ presets: { dire: [{ id: "a", label: "Old", above: "", text: "Old", below: "" }, { id: "b", label: "New", above: "", text: "New", below: "", sound: "whispers", soundFile: "" }] } })}`,
      () => seen.preloads, r => r.includes(own("whispers")) && r.length === 6 && !r.some(src => src.includes("undefined"))),

    test("plays nothing at volume 0", "", async () => {
      await game.settings.set("kingmaker-announcements", "bannerVolume", 0);
      await api.announce({ style: "banner", text: "Hello" });
      await onScreen();
      return seen.sounds.length;
    }, r => r === 0),

    // --- scenes. In these, `go` enters a scene and says how many announcements have been shown so far.
    ...[
      ["first time only", "as=p1", "first", [1, 1, 1]],
      ["every time", "as=p1", "always", [1, 1, 2]]
    ].map(([label, query, when, want]) => test(`a scene shows its announcement ${label}, and not for redraws or level changes`, `${query}&when=${when}`, async () => {
      const when = new URLSearchParams(location.search).get("when"), counts = [];
      await game.settings.set("kingmaker-announcements", "duration", 0.01);
      const fort = makeScene("fort", { style: "place", text: "The Stag Lord's Fort", sound: "lute", when, id: "v1" }), other = makeScene("other", null);
      const go = async scene => { enter(scene); await new Promise(r => setTimeout(r, 1250)); return seen.sounds.length; };
      counts.push(await go(fort), await go(fort)); await go(other); counts.push(await go(fort));
      return { counts, sound: seen.sounds[0].src, preloaded: seen.preloads.includes("modules/kingmaker-announcements/sounds/lute.ogg"), seenFlag: game.user.flags["kingmaker-announcements"]?.seen ?? null, queries: seen.queries.length };
    }, r => eq(r.counts, want) && r.sound === own("lute") && r.preloaded && eq(r.seenFlag, when === "first" ? { fort: "v1" } : null) && r.queries === 0)),

    test("a new ID shows a scene's announcement again", "as=p1", async () => {
      game.user.flags["kingmaker-announcements"] = { seen: { fort: "v1" } };
      enter(makeScene("fort", { style: "place", text: "Rebuilt", when: "first", id: "v2" }));
      await onScreen();
      return document.querySelector(".kma-text").textContent;
    }, r => r === "Rebuilt"),

    test("passing through a scene shows nothing, and it still counts as unseen", "as=p1", async () => {
      enter(makeScene("fort", { style: "place", text: "Fort", when: "first", id: "v1" }));
      await new Promise(r => setTimeout(r, 200));
      enter(makeScene("other", null));
      await new Promise(r => setTimeout(r, 1200));
      return { shown: seen.sounds.length, flags: game.user.flags };
    }, r => r.shown === 0 && eq(r.flags, {})),

    test("waits for the first click after joining, so the sound isn't lost", "as=p1&locked", async () => {
      enter(makeScene("fort", { style: "place", text: "Fort", when: "first", id: "v1" }));
      await new Promise(r => setTimeout(r, 1200));
      const before = !!document.querySelector(".kma");
      unlockAudio();
      await onScreen();
      return { before, sounds: seen.sounds.length };
    }, r => !r.before && r.sounds === 1),

    test("a GM sees it only when the scene is active, including on activating the one they're in", "", async () => {
      const fort = makeScene("fort", { style: "place", text: "Fort", when: "first", id: "v1" }, { active: false });
      enter(fort);
      await new Promise(r => setTimeout(r, 1200));
      const looking = seen.sounds.length;
      fort.active = true; fire("updateScene", fort, { active: true });
      await onScreen();
      return { looking, active: seen.sounds.length };
    }, r => r.looking === 0 && r.active === 1),

    test("ignores a scene with no announcement or a broken one", "as=p1", async () => {
      for (const [i, data] of [undefined, null, {}, "x", { style: "nope", text: "x" }, { style: "dire", text: "" }].entries()) enter(makeScene(`s${i}`, data));
      await new Promise(r => setTimeout(r, 1200));
      return seen.sounds.length;
    }, r => r === 0),

    // --- chat
    test("chat record follows each style's default and escapes HTML", "", async () => {
      await api.announce({ style: "remember", text: "quiet" });
      await api.announce({ style: "banner", text: "<img src=x>", above: "top" });
      return seen.chat;
    }, r => r.length === 1 && r[0].content.includes("&lt;img") && !r[0].content.includes("<img") && r[0].content.indexOf("top") < r[0].content.indexOf("&lt;img") && !r[0].content.includes("below") && eq(r[0].whisper, [])),

    // --- startup
    test("makes the macro once only", "", async () => {
      await new Promise(r => setTimeout(r, 50)); fire("ready"); await new Promise(r => setTimeout(r, 50));
      return seen.macros;
    }, r => r.length === 1 && r[0].type === "script" && r[0].command.includes("api.open()")),

    test("warns about a stale cached script", "version=9.9.9", () => seen.notices.filter(n => n.kind === "error").length, r => r === 1),
    test("no such warning normally, and every label exists", "", async () => {
      api.open(); await new Promise(r => setTimeout(r, 50));
      document.querySelector(".kma-defaults").click(); await new Promise(r => setTimeout(r, 50));
      const labels = [...document.querySelectorAll(".kma-window, .kma-window *")].map(n => [n.textContent, n.placeholder].join(" ")).join(" ");
      const settings = Object.values(game.registered).flatMap(s => [s.name, s.hint, s.label]).filter(Boolean).map(k => game.i18n.localize(k));
      return { errors: seen.notices.filter(n => n.kind === "error").length, missing: /KMA\./.test(labels + settings.join(" ")) };
    }, r => r.errors === 0 && !r.missing)
  ];
  const tests = Promise.all(Array.from({ length: 4 }, worker));

  // --- the window, used as the GM would
  const page = await newPage(browser, 1280, 800);
  const value = key => page.locator(`.kma-window [name=${key}]`).inputValue();
  const field = key => page.locator(`.kma-window [name=${key}]`);
  const expect = async (label, got, want) => check(`${name} window: ${label}`, eq(await got, want), await got);
  const picture = async file => {
    if (!pictures) return;
    await page.waitForTimeout(400); // let Foundry's button and field transitions finish
    await page.locator(".kma-window").last().screenshot({ path: path.join(pictures, `${name}-window-${file}.png`), style: ".kma { display: none !important; }" });
  };

  await visit(page, CSS);
  await page.evaluate(() => { api.open(); });
  await field("text").waitFor();
  const lines = () => Promise.all([value("above"), value("text"), value("below")]);
  const preset = label => field("preset").selectOption({ label });
  const labels = group => page.locator(`.kma-window optgroup[label="${group}"] option`).allTextContents();
  const dialog = part => page.locator(`.dialog ${part}`);
  const saveAs = async (label, slot) => {
    await page.click(".kma-save");
    if (label !== undefined) await dialog("[name=label]").fill(label);
    if (slot !== undefined) await dialog("[name=slot]").setChecked(slot);
    await dialog("[data-action=ok]").click();
    await page.waitForFunction(() => !document.querySelector(".dialog"));
  };

  await expect("starts with no placeholder in the text", value("text"), " has joined the Kingdom");
  await expect("and the cursor in the name box", page.evaluate(() => document.activeElement.name), "name");
  await page.click(".kma-announce");
  await expect("won't announce without a name", page.evaluate(() => [seen.queries.length, seen.notices.at(-1).kind]), [0, "warn"]);
  await field("name").fill("The Sootscale Clan");
  await expect("name goes into the text", value("text"), "The Sootscale Clan has joined the Kingdom");
  await field("above").fill("For ill or good...");
  await field("below").fill("Only time will tell...");
  await picture("filled");
  await field("name").fill("Oleg");
  await expect("changing the name keeps typed-in lines", lines(), ["For ill or good...", "Oleg has joined the Kingdom", "Only time will tell..."]);
  await field("text").fill("Svetlana has joined the Kingdom");
  await expect("a name typed into the text reaches the name box", value("name"), "Svetlana");
  await field("text").fill("Oleg joins us, grumbling");
  await field("name").fill("Svetlana");
  await expect("changing the name keeps typed-in text", value("text"), "Oleg joins us, grumbling");
  await page.click(".kma-reset");
  await expect("reset brings the preset back", lines(), ["", "Svetlana has joined the Kingdom", ""]);
  await field("name").fill("5");
  await preset("Kingdom Level …");
  await expect("the level preset fills all three lines", lines(), ["Thanks to your achievements...", "Kingdom Level 5", "The Stolen Lands take notice"]);
  await field("above").fill("");
  await field("name").fill("6");
  await expect("a line cleared on purpose stays cleared", lines(), ["", "Kingdom Level 6", "The Stolen Lands take notice"]);

  await page.click(".kma-preview");
  await page.waitForSelector(".kma-banner");
  await expect("preview is private and leaves the window open", page.evaluate(() => [seen.queries.length, seen.chat.length, !!document.querySelector(".kma-window")]), [0, 0, true]);

  // saving and removing presets
  const mine = () => labels("My presets");
  await expect("ready-made presets can't be deleted", page.locator(".kma-delete").isVisible(), false);
  await preset("… has joined the Kingdom");
  await field("name").fill("Jubilost");
  await field("text").fill("Jubilost owes you one");
  await field("above").fill("Jubilost nods...");
  await page.click(".kma-save");
  await expect("suggests a name for the preset", dialog("[name=label]").inputValue(), "… owes you one");
  if (pictures) await dialog("").first().screenshot({ path: path.join(pictures, `${name}-window-save.png`), style: ".kma { display: none !important; }" });
  await dialog("[data-action=close]").click();
  await expect("cancelling saves nothing", mine(), []);
  await saveAs();
  await expect("a saved preset is listed and chosen", Promise.all([mine(), field("preset").locator("option:checked").textContent()]), [["… owes you one"], "… owes you one"]);
  await field("name").fill("Linzi");
  await expect("and takes a new name in every line", lines(), ["Linzi nods...", "Linzi owes you one", ""]);
  await picture("saved");
  await expect("the window fits a small laptop screen", page.locator(".kma-announce").boundingBox().then(box => box.y + box.height < 768), true);
  await field("text").fill("Linzi owes you two");
  await saveAs();
  await expect("saving again under the same name replaces it", Promise.all([mine(), value("text")]), [["… owes you one"], "Linzi owes you two"]);
  await preset("… has joined the Kingdom");
  await field("text").fill("Linzi sings");
  await saveAs(undefined, false);
  await expect("saved without a slot, the name stays", Promise.all([mine(), value("text"), field("name").isDisabled()]), [["… owes you one", "Linzi sings"], "Linzi sings", true]);
  await preset("… has joined the Kingdom");
  await field("name").fill("Amiri");
  await saveAs("<b>Mine</b>");
  await expect("HTML in a preset's name stays text", mine(), ["… owes you one", "Linzi sings", "<b>Mine</b>"]);
  await page.click(".kma-delete");
  await expect("asks before deleting", dialog("p").textContent(), 'Delete the preset "<b>Mine</b>"?');
  await dialog("[data-action=no]").click();
  await expect("and keeps it if told no", mine().then(list => list.length), 3);
  await page.click(".kma-delete");
  await dialog("[data-action=yes]").click();
  await page.waitForFunction(() => document.querySelectorAll(".kma-window [name=preset] option").length === 6);
  await expect("deletes it if told yes", Promise.all([mine(), value("text")]), [["… owes you one", "Linzi sings"], "Amiri has joined the Kingdom"]);

  await field("style").selectOption("dire");
  await expect("presets belong to their type", mine(), []);
  await expect("Dire News has both optional lines", Promise.all([field("above").isVisible(), field("below").isVisible(), value("text")]), [true, true, "Amiri has fallen"]);
  await preset("Unrest grows in the Kingdom");
  await expect("a preset without a name turns the name box off", field("name").isDisabled(), true);
  await field("style").selectOption("place");
  await expect("so does Place Discovered have both lines", Promise.all([field("above").isVisible(), field("below").isVisible(), value("text")]), [true, true, "Amiri"]);
  await field("above").fill("You have found");
  await saveAs();
  await expect("a place preset is named after all its lines", mine(), ["You have found / …"]);

  // a sound for each preset
  const played = () => page.evaluate(() => seen.sounds.map(s => [s.src.split("/").pop(), s.volume, s.stopped]));
  const sound = label => field("sound").selectOption({ label });
  await field("style").selectOption("banner");
  await expect("a ready-made preset starts with the type's default sound", field("sound").locator("option:checked").textContent(), "Default (Victory)");
  await preset("… has been founded");
  await sound("War Horns");
  await page.evaluate(() => { seen.sounds.length = 0; });
  await page.click(".kma-play");
  await expect("the play button tries the chosen sound, only here", Promise.all([played(), page.evaluate(() => [seen.sounds[0].push, seen.queries.length])]), [[["war-horns.ogg", 1, false]], [false, 0]]);
  await picture("sound");
  await page.click(".kma-save");
  await expect("saving a ready-made preset with a new sound keeps its name", dialog("[name=label]").inputValue(), "… has been founded");
  await dialog("[data-action=ok]").click();
  await page.waitForFunction(() => !document.querySelector(".dialog"));
  const readyMade = ["… has joined the Kingdom", "… has been founded", "… defeated", "Kingdom Level …"];
  await expect("it takes the ready-made one's place", Promise.all([labels("Ready-made"), mine(), page.locator(".kma-delete").isVisible()]), [readyMade, ["… owes you one", "Linzi sings"], true]);
  await preset("… defeated");
  await expect("another preset goes back to the default sound", value("sound"), "standard");
  await preset("… has been founded");
  await expect("and it remembers its own", Promise.all([value("sound"), value("text")]), ["war-horns", "Amiri has been founded"]);
  await sound("Whispers");
  await field("style").selectOption("dire");
  await expect("a sound picked by hand survives changing type", value("sound"), "whispers");
  await field("style").selectOption("banner");
  await preset("… has been founded");
  await page.click(".kma-delete");
  await expect("deleting it offers the original back", dialog("p").textContent(), 'Delete your version of "… has been founded" and go back to the original?');
  await dialog("[data-action=yes]").click();
  await page.waitForFunction(() => document.querySelector(".kma-window [name=sound]").value === "standard");
  await expect("and brings it back", Promise.all([labels("Ready-made"), field("preset").locator("option:checked").textContent(), page.locator(".kma-delete").isVisible()]), [readyMade, "… has been founded", false]);
  await preset("… has joined the Kingdom");
  await field("above").fill("For ill or good...");
  await page.click(".kma-save");
  await expect("new lines don't suggest replacing the plain preset", dialog("[name=label]").inputValue(), "For ill or good... / … has joined the Kingdom");
  await dialog("[data-action=close]").click();
  await preset("… owes you one");
  await field("insist").check();
  await sound("My own file");
  await field("soundFile").fill("worlds/mine.ogg");
  await saveAs();
  await preset("Linzi sings");
  await expect("the file box only shows for your own file", field("soundFile").isVisible(), false);
  await expect("making sure is off unless the preset says so", field("insist").isChecked(), false);
  await preset("… owes you one");
  await expect("a preset can keep your own file", Promise.all([value("sound"), value("soundFile"), field("soundFile").isVisible(), field("insist").isChecked()]), ["custom", "worlds/mine.ogg", true, true]);
  await page.evaluate(() => { seen.sounds.length = 0; });
  await page.evaluate(() => foundry.applications.instances.get("kingmaker-announcements-window").close());
  await page.evaluate(() => { api.open(); });
  await field("text").waitFor();
  await preset("Linzi sings");
  await expect("presets are still there when the window is reopened", value("text"), "Linzi sings");
  await preset("… has joined the Kingdom");

  await expect("chat starts ticked for the banner", field("chat").isChecked(), true);
  await field("style").selectOption("remember");
  await expect("and unticked for Remembered", field("chat").isChecked(), false);
  await expect("the negative one has its own presets", labels("Ready-made"), ["… will remember that", "… didn't like that"]);
  await field("style").selectOption({ label: "Remembered (Positive)" });
  await expect("and so does the positive one", labels("Ready-made"), ["… will remember that", "… liked that"]);
  await field("style").selectOption({ label: "Remembered (Negative)" });
  await expect("lines the type lacks are hidden", Promise.all([field("above").isVisible(), field("below").isVisible()]), [false, false]);
  await field("name").fill("Jubilost");
  await field("audience").selectOption("chosen");
  await page.click(".kma-announce");
  await expect("won't announce to nobody", page.evaluate(() => [seen.queries.length, !!document.querySelector(".kma-window")]), [0, true]);
  await expect("offline players can't be picked", page.locator(".kma-players input[value=p3]").isDisabled(), true);
  await page.check(".kma-players input[value=p1]");
  await picture("chosen");
  await page.click(".kma-announce");
  await expect("announces to the chosen player and closes", page.evaluate(() => [seen.queries.map(q => [q.to, q.data.text]), !!document.querySelector(".kma-window")]), [[["p1", "Jubilost will remember that"]], false]);

  await page.evaluate(() => { canvas.tokens.controlled = [{ document: { name: "Hargulka", playersCanSeeName: false } }]; api.open(); });
  await field("text").waitFor();
  await expect("a selected token fills in the name", value("text"), "Hargulka has joined the Kingdom");
  await expect("and warns when players can't see it", page.locator(".kma-warning").isVisible(), true);
  await picture("hidden-name");
  await page.evaluate(() => { canvas.tokens.controlled = [{ document: { name: "Oleg", playersCanSeeName: true } }]; api.open(); });
  await expect("using the macro again takes the new token", Promise.all([value("text"), page.locator(".kma-warning").isVisible(), page.locator(".kma-window").count()]), ["Oleg has joined the Kingdom", false, 1]);

  // --- the sound window
  await visit(page, `${CSS}rpg`);
  await page.evaluate(() => { api.open(); });
  await page.click(".kma-defaults");
  await field("bannerChoice").waitFor();
  const play = style => page.locator(".kma-window fieldset").filter({ has: page.locator(`[name=${style}Choice]`) }).locator(".kma-play").click();
  const get = key => page.evaluate(k => game.settings.get("kingmaker-announcements", k), key);
  await page.evaluate(() => document.querySelector(".kma-defaults").click());
  await expect("sounds: opens only once, and no longer from the settings", page.evaluate(() => [document.querySelectorAll(".kma-sound-grid").length, Object.keys(game.menus)]), [1, []]);
  await expect("sounds: says what standard is", field("direChoice").locator("option").first().textContent(), "Standard (You Died)");
  const offered = await Promise.all(["banner", "dire", "place", "rememberGood", "remember"].map(style => field(`${style}Choice`).locator("optgroup option").allTextContents()));
  await expect("sounds: every type can use every sound", [new Set(offered.map(String)).size, offered[0].length], [1, soundFiles.length + 2]);
  await play("banner");
  await field("bannerChoice").selectOption({ label: "War Horns" });
  await field("bannerVolume").fill("50");
  await play("banner");
  await expect("sounds: plays the choice before saving, and stops the last one", played(), [["victory.ogg", 1, true], ["war-horns.ogg", 0.5, false]]);
  await expect("sounds: trying one out saves nothing", get("bannerChoice"), "standard");
  await expect("sounds: the file box only shows for your own file", field("rememberSound").isVisible(), false);
  await field("rememberChoice").selectOption({ label: "My own file" });
  await field("rememberSound").fill("worlds/mine.ogg");
  await field("placeChoice").selectOption({ label: "My own file" });
  await expect("sounds: minimums start at off and 50", Promise.all([value("minimumLoudness"), value("insistLoudness")]), ["0", "50"]);
  await field("minimumLoudness").fill("20");
  await picture("sounds");
  await expect("sounds: fits a small laptop screen", page.locator(".kma-save-sounds").boundingBox().then(box => box.y + box.height < 768), true);
  await page.click(".kma-save-sounds");
  await page.waitForFunction(() => !document.querySelector(".kma-sound-grid"));
  await expect("sounds: the announcement window shows the new default", field("sound").locator("option").first().textContent(), "Default (War Horns)");
  await expect("sounds: saves every choice", Promise.all(["bannerChoice", "bannerVolume", "rememberChoice", "rememberSound", "direChoice", "minimumLoudness", "insistLoudness"].map(get)), ["war-horns", 50, "custom", "worlds/mine.ogg", "standard", 20, 50]);
  await expect("sounds: no file given means standard", get("placeChoice"), "standard");
  await expect("sounds: closing stops the sound", played().then(list => list.at(-1)[2]), true);
  await page.click(".kma-defaults");
  await field("bannerChoice").waitFor();
  await expect("sounds: shows what was saved", Promise.all([value("bannerChoice"), value("bannerVolume"), value("rememberSound")]), ["war-horns", "50", "worlds/mine.ogg"]);

  // --- a scene's settings
  await visit(page, CSS);
  const inScene = part => page.locator(`.scene-config .kma-scene ${part}`);
  const stored = () => page.evaluate(() => fort.getFlag("kingmaker-announcements", "onLoad"));
  const reopen = () => page.evaluate(() => { panel?.save(); globalThis.panel = openSceneConfig(fort); });
  await page.evaluate(() => { globalThis.fort = makeScene("fort", null, { name: "Map 12", navName: "The Stag Lord's Fort" }); globalThis.panel = openSceneConfig(fort); });
  await expect("scene: starts with nothing to show", Promise.all([inScene(".kma-scene-summary").textContent(), inScene(".kma-scene-remove").isVisible(), inScene("select").isVisible()]), ["Nothing is announced when players arrive here.", false, false]);
  await page.click(".kma-scene-choose");
  await field("text").waitFor();
  await expect("scene: suggests a place, named as players know it", Promise.all([value("style"), value("text")]), ["place", "The Stag Lord's Fort"]);
  await expect("scene: leaves out who it's for and the chat log", Promise.all([field("audience").count(), field("chat").count(), page.locator(".kma-announce").textContent()]), [0, 0, " Use for This Scene"]);
  await field("below").fill("The Greenbelt");
  await sound("Doom Horn");
  await field("insist").check();
  await picture("scene-choose");
  await page.click(".kma-announce");
  await page.waitForFunction(() => !document.querySelector(".kma-window"));
  await expect("scene: shows what was chosen, and sends nothing", Promise.all([inScene(".kma-scene-summary").textContent(), page.evaluate(() => seen.queries.length)]), ["Place Discovered: The Stag Lord's Fort / The Greenbelt", 0]);
  await expect("scene: nothing is kept until the scene is saved", stored(), null);
  await page.evaluate(() => panel.draw());
  await expect("scene: a redraw of the panel doesn't lose it", inScene(".kma-scene-summary").textContent(), "Place Discovered: The Stag Lord's Fort / The Greenbelt");
  if (pictures) await page.locator(".scene-config").screenshot({ path: path.join(pictures, `${name}-window-scene.png`) });
  await reopen();
  const { id: firstId, ...first } = await stored();
  check(`${name} window: scene: saves everything`, eq(first, { style: "place", text: "The Stag Lord's Fort", above: "", below: "The Greenbelt", sound: "doom-horn", soundFile: "", insist: true, when: "first" }) && !!firstId, first);
  await page.click(".kma-scene-choose");
  await field("text").waitFor();
  await expect("scene: changing it starts from what was saved", Promise.all([value("text"), value("below"), value("sound"), field("insist").isChecked()]), ["The Stag Lord's Fort", "The Greenbelt", "doom-horn", true]);
  await page.click(".kma-announce");
  await page.waitForFunction(() => !document.querySelector(".kma-window"));
  await expect("scene: the same words don't count as news", inScene("input[type=checkbox]").isChecked(), false);
  await reopen();
  await expect("scene: so players who saw it stay done", stored().then(s => s.id === firstId), true);
  await page.click(".kma-scene-choose");
  await field("style").selectOption("banner");
  await preset("… defeated");
  await field("name").fill("The Stag Lord");
  await page.click(".kma-announce");
  await page.waitForFunction(() => !document.querySelector(".kma-window"));
  await expect("scene: different words do", inScene("input[type=checkbox]").isChecked(), true);
  await reopen();
  await expect("scene: so everyone sees the new one", stored().then(s => [s.text, s.id === firstId]), ["The Stag Lord defeated", false]);
  await page.click(".kma-scene-choose");
  await field("text").waitFor();
  await expect("scene: finds the preset it came from", Promise.all([field("preset").locator("option:checked").textContent(), value("name")]), ["… defeated", "The Stag Lord"]);
  await page.evaluate(() => { panel.element.querySelector("select").value = "always"; panel.element.querySelector("select").dispatchEvent(new Event("change")); panel.save(); });
  await page.waitForFunction(() => !document.querySelector(".kma-window"));
  await expect("scene: closing the panel closes the window with it", stored().then(s => s.when), "always");
  await page.evaluate(() => { globalThis.panel = openSceneConfig(fort); });
  await inScene(".kma-scene-remove").click();
  await page.evaluate(() => panel.save());
  await expect("scene: can be removed", stored(), null);
  await page.close();
  await tests;
}

await Promise.all(Object.entries(browsers).map(async ([name, launch]) => {
  const browser = await launch();
  await run(browser, name);
  await browser.close();
}));
finish();
