// Screenshots and checks every style in real browsers.
// Run with: PLAYWRIGHT=/path/to/node_modules/playwright-core node test/looks.mjs <output folder>
import http from "node:http";
import { createRequire } from "node:module";
import { readFile, mkdir } from "node:fs/promises";
import { homedir } from "node:os";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
const out = path.resolve(process.argv[2] ?? "dist/looks");
const { chromium, firefox } = createRequire(import.meta.url)(process.env.PLAYWRIGHT ?? "playwright-core");
const cache = path.join(homedir(), ".cache/ms-playwright");
const browsers = {
  chromium: () => chromium.launch({ executablePath: process.env.CHROMIUM ?? `${cache}/chromium-1243/chrome-linux64/chrome` }),
  firefox: () => firefox.launch({ executablePath: process.env.FIREFOX ?? `${cache}/firefox-1572/firefox/firefox` })
};
const types = { ".js": "text/javascript", ".css": "text/css", ".html": "text/html", ".ttf": "font/ttf" };

const server = http.createServer(async (req, res) => {
  const file = path.join(root, path.normalize(new URL(req.url, "http://x").pathname));
  try {
    const body = await readFile(file);
    res.writeHead(200, { "content-type": types[path.extname(file)] ?? "application/octet-stream" }).end(body);
  } catch { res.writeHead(404).end(); }
}).listen(0, "127.0.0.1");
await new Promise(resolve => server.once("listening", resolve));
const base = `http://127.0.0.1:${server.address().port}/test/stage.html`;

const LONG = "The Honorable and Ancient Brotherhood of the Sootscale Clan and All of Its Many Cousins";
const shots = [
  ["banner", { style: "banner", text: "The Sootscale Clan has joined the Kingdom" }],
  ["banner-long", { style: "banner", text: `${LONG} has joined the Kingdom` }],
  ["milestone", { style: "milestone", text: "Kingdom Level 5", subtitle: "The Stolen Lands take notice" }],
  ["dire", { style: "dire", text: "Unrest grows in the Kingdom" }],
  ["place", { style: "place", text: "The Stag Lord's Fort", subtitle: "The Greenbelt" }],
  ["place-long", { style: "place", text: LONG, subtitle: "" }],
  ["remember", { style: "remember", text: "Jubilost will remember that" }],
  ["remember-long", { style: "remember", text: `${LONG} will remember that` }]
];

let fails = 0;
const check = (label, ok) => { if (!ok) fails++; console.log(`${ok ? "ok  " : "FAIL"} ${label}`); };
await mkdir(out, { recursive: true });

await Promise.all(Object.entries(browsers).map(async ([browserName, launch]) => {
  const browser = await launch();
  await Promise.all([[1920, 1080], [1366, 768]].map(async ([width, height]) => {
    for (const map of ["bright", "dark"]) {
      const page = await browser.newPage({ viewport: { width, height } });
      page.on("pageerror", err => check(`${browserName}: no page error (${err.message})`, false));
      for (const [name, announcement] of shots) {
        const at = `${browserName} ${width} ${map} ${name}`;
        await page.goto(`${base}?map=${map}`);
        await page.waitForFunction(() => globalThis.overlay);
        await page.evaluate(a => { globalThis.done = false; overlay.enqueue(a).then(() => globalThis.done = true); }, announcement);
        await page.waitForSelector(".kma");
        const state = await page.evaluate(() => {
          // hold every animation at the middle of its run, so the picture doesn't depend on timing
          for (const a of document.getAnimations()) { a.pause(); a.currentTime = a.effect.getComputedTiming().duration * 0.5; }
          const box = document.querySelector(".kma-text").getBoundingClientRect();
          return { font: document.fonts.check("600 40px Cinzel"), box: box.toJSON(), w: innerWidth, h: innerHeight };
        });
        check(`${at}: text is on screen, font loaded`, state.font && state.box.left >= 0 && state.box.right <= state.w && state.box.top >= 0 && state.box.bottom <= state.h * 0.75);
        await page.screenshot({ path: path.join(out, `${browserName}-${width}-${map}-${name}.png`) });
        await page.mouse.click(width * 0.4, height / 2);
        check(`${at}: clicks pass through`, await page.evaluate(() => globalThis.clicks) === 1);
      }
      await page.close();
    }
  }));

  const page = await browser.newPage({ viewport: { width: 1366, height: 768 } });
  await page.goto(`${base}?map=dark`);
  await page.waitForFunction(() => globalThis.overlay);
  const order = await page.evaluate(async () => {
    const seen = [], max = [];
    const go = text => overlay.enqueue({ style: "remember", text }, { speed: 0.1, onStart: () => { seen.push(text); max.push(document.querySelectorAll(".kma").length); } });
    go("first"); go("<b>second</b>"); await go("third");
    return { seen, max, left: document.querySelectorAll(".kma").length };
  });
  check(`${browserName}: queue plays in order, one at a time`, order.seen.join() === "first,<b>second</b>,third" && order.max.every(n => n === 1));
  check(`${browserName}: overlay is removed afterward`, order.left === 0);
  await page.goto(`${base}?map=dark&calm`);
  await page.waitForFunction(() => globalThis.overlay);
  const calm = await page.evaluate(async () => {
    overlay.enqueue({ style: "banner", text: "Calm <b>text</b>" });
    await new Promise(r => { const t = setInterval(() => document.querySelector(".kma") && (clearInterval(t), r()), 10); });
    return { names: [...new Set(document.getAnimations().map(a => a.animationName))], html: document.querySelector(".kma-text").children.length };
  });
  check(`${browserName}: photosensitive mode only fades`, calm.names.join() === "kma-fade");
  check(`${browserName}: HTML in the text stays text`, calm.html === 0);
  await browser.close();
}));
server.close();
console.log(fails ? `${fails} FAILED` : "all passed");
process.exit(fails ? 1 : 0);
