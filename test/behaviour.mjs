// Checks what the module does, against a stand-in for Foundry (test/fake-foundry.js), in real browsers.
// Run with: node test/behaviour.mjs [folder for pictures of the window]
import path from "node:path";
import { browsers, check, finish, newPage, visit } from "./harness.mjs";

const pictures = process.argv[2];
const CSS = process.env.FOUNDRY_CSS ? "foundryCss&" : "";
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);

async function run(browser, name) {
  const test = async (label, query, fn, verify) => {
    const page = await newPage(browser);
    await visit(page, query);
    const got = await page.evaluate(fn);
    check(`${name}: ${label}`, verify(got), got);
    await page.close();
  };

  await Promise.all([
    // --- sending
    test("goes to every other active user, and shows here too", "", async () => {
      await api.announce({ style: "banner", text: "Hello", chat: false });
      await onScreen();
      return { to: seen.queries.map(q => q.to), here: !!document.querySelector(".kma-banner"), data: seen.queries[0].data };
    }, r => eq(r.to, ["p1", "p2"]) && r.here && eq(r.data, { style: "banner", text: "Hello", above: "", below: "" })),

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
        dire: clean({ style: "dire", text: " a  b ", above: "no", below: "no", extra: 1 })
      };
    }, r => r.bad.every(x => x === null) && r.length === 200 && eq(r.dire, { style: "dire", text: "a b", above: "", below: "" })),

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
      ["its own sound without RPG Numbers", "", null, "modules/kingmaker-announcements/sounds/victory.ogg"],
      ["RPG Numbers' sound when that is active", "rpg", null, "modules/pf2e-rpg-numbers/resources/sounds/eldenRingVictoryReverb.ogg"],
      ["the GM's own file before either", "rpg", "worlds/mine.ogg", "worlds/mine.ogg"],
      ["nothing while the browser's audio is locked", "locked", null, undefined]
    ].map(([label, query, custom, want]) => test(`plays ${label}`, `${query}&custom=${custom ?? ""}`, async () => {
      const custom = new URLSearchParams(location.search).get("custom");
      if (custom) await game.settings.set("kingmaker-announcements", "bannerSound", custom);
      await api.announce({ style: "banner", text: "Hello" });
      await onScreen();
      return seen.sounds;
    }, r => r[0]?.src === want && (!want || (r.length === 1 && r[0].volume === 1 && r[0].push === false && r[0].channel === "interface")))),

    test("the RPG Numbers setting switches both big types to the module's own sounds, and loads them", "rpg", async () => {
      const before = seen.preloads.length;
      await game.settings.set("kingmaker-announcements", "useRpgNumbers", false);
      const loaded = seen.preloads.slice(before);
      await game.settings.set("kingmaker-announcements", "duration", 0.01);
      for (const style of ["banner", "dire"]) await api.announce({ style, text: "Hello" });
      while (seen.sounds.length < 2) await new Promise(r => setTimeout(r, 20));
      const { scope, config, default: on } = game.registered.useRpgNumbers;
      return { sounds: seen.sounds.map(s => s.src.split("/").slice(1).join("/")), borrowed: loaded.filter(s => s.includes("rpg-numbers")).length, loaded: loaded.length, scope, config, on };
    }, r => eq(r.sounds, ["kingmaker-announcements/sounds/victory.ogg", "kingmaker-announcements/sounds/dire.ogg"]) && r.borrowed === 0 && r.loaded === 4 && r.scope === "world" && r.config && r.on === true),

    test("a chosen file still wins with the RPG Numbers setting off", "rpg", async () => {
      await game.settings.set("kingmaker-announcements", "useRpgNumbers", false);
      await game.settings.set("kingmaker-announcements", "direSound", "worlds/mine.ogg");
      await api.announce({ style: "dire", text: "Hello" });
      await onScreen();
      return seen.sounds.map(s => s.src);
    }, r => eq(r, ["worlds/mine.ogg"])),

    test("plays nothing at volume 0", "", async () => {
      await game.settings.set("kingmaker-announcements", "bannerVolume", 0);
      await api.announce({ style: "banner", text: "Hello" });
      await onScreen();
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
      const labels = [...document.querySelectorAll(".kma-window, .kma-window *")].map(n => [n.textContent, n.placeholder].join(" ")).join(" ");
      const settings = Object.values(game.registered).flatMap(s => [s.name, s.hint]).filter(Boolean).map(k => game.i18n.localize(k));
      return { errors: seen.notices.filter(n => n.kind === "error").length, missing: /KMA\./.test(labels + settings.join(" ")) };
    }, r => r.errors === 0 && !r.missing)
  ]);

  // --- the window, used as the GM would
  const page = await newPage(browser, 1280, 800);
  const value = key => page.locator(`.kma-window [name=${key}]`).inputValue();
  const field = key => page.locator(`.kma-window [name=${key}]`);
  const expect = async (label, got, want) => check(`${name} window: ${label}`, eq(await got, want), await got);
  const picture = async file => {
    if (!pictures) return;
    await page.waitForTimeout(400); // let Foundry's button and field transitions finish
    await page.locator(".kma-window").screenshot({ path: path.join(pictures, `${name}-window-${file}.png`), style: ".kma { display: none !important; }" });
  };

  await visit(page, CSS);
  await page.evaluate(() => { api.open(); });
  await field("text").waitFor();
  await expect("starts on the first wording, with a blank for the name", value("text"), "___ has joined the Kingdom");
  await page.click(".kma-announce");
  await expect("won't announce without a name", page.evaluate(() => [seen.queries.length, seen.notices.at(-1).kind]), [0, "warn"]);
  await field("name").fill("The Sootscale Clan");
  await expect("name goes into the text", value("text"), "The Sootscale Clan has joined the Kingdom");
  await expect("optional lines start empty", Promise.all([value("above"), value("below")]), ["", ""]);
  await field("above").fill("For ill or good...");
  await field("below").fill("Only time will tell...");
  await picture("filled");
  await field("name").fill("Oleg");
  await expect("changing the name keeps typed-in lines", Promise.all([value("above"), value("text"), value("below")]), ["For ill or good...", "Oleg has joined the Kingdom", "Only time will tell..."]);
  await field("text").fill("Oleg joins us, grumbling");
  await field("name").fill("Svetlana");
  await expect("changing the name keeps typed-in text", value("text"), "Oleg joins us, grumbling");
  await page.click(".kma-reset");
  await expect("undo brings the prefill back", Promise.all([value("above"), value("text"), value("below")]), ["", "Svetlana has joined the Kingdom", ""]);
  await field("name").fill("5");
  await field("wording").selectOption({ index: 3 });
  await expect("the level wording fills all three lines", Promise.all([value("above"), value("text"), value("below")]), ["Thanks to your achievements...", "Kingdom Level 5", "The Stolen Lands take notice"]);
  await field("above").fill("");
  await field("name").fill("6");
  await expect("a line cleared on purpose stays cleared", Promise.all([value("above"), value("text")]), ["", "Kingdom Level 6"]);

  await page.click(".kma-preview");
  await page.waitForSelector(".kma-banner");
  await expect("preview is private and leaves the window open", page.evaluate(() => [seen.queries.length, seen.chat.length, !!document.querySelector(".kma-window")]), [0, 0, true]);

  await expect("chat starts ticked for the banner", field("chat").isChecked(), true);
  await field("style").selectOption("remember");
  await expect("and unticked for Remembered", field("chat").isChecked(), false);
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
  await page.close();
}

await Promise.all(Object.entries(browsers).map(async ([name, launch]) => {
  const browser = await launch();
  await run(browser, name);
  await browser.close();
}));
finish();
