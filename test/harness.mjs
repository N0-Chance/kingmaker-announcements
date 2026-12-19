// Shared by the test files: serves the repo, starts real browsers, and keeps score.
// Needs playwright-core: set PLAYWRIGHT=/path/to/node_modules/playwright-core if it isn't installed here.
import http from "node:http";
import { createRequire } from "node:module";
import { readFile } from "node:fs/promises";
import { homedir } from "node:os";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
const { chromium, firefox } = createRequire(import.meta.url)(process.env.PLAYWRIGHT ?? "playwright-core");
const cache = path.join(homedir(), ".cache/ms-playwright");
export const browsers = {
  chromium: () => chromium.launch({ executablePath: process.env.CHROMIUM ?? `${cache}/chromium-1243/chrome-linux64/chrome` }),
  firefox: () => firefox.launch({ executablePath: process.env.FIREFOX ?? `${cache}/firefox-1572/firefox/firefox` })
};

const types = { ".js": "text/javascript", ".css": "text/css", ".html": "text/html", ".json": "application/json" };
const server = http.createServer(async (req, res) => {
  const { pathname } = new URL(req.url, "http://localhost");
  const file = pathname === "/foundry.css" && process.env.FOUNDRY_CSS ? process.env.FOUNDRY_CSS : path.join(root, path.normalize(pathname));
  const body = await readFile(file).catch(() => null);
  res.writeHead(body ? 200 : 404, { "content-type": types[path.extname(file)] ?? "application/octet-stream" }).end(body ?? "");
}).listen(0, "127.0.0.1");
await new Promise(resolve => server.once("listening", resolve));

let fails = 0, passes = 0;
export function check(label, ok, detail) {
  ok ? passes++ : fails++;
  if (!ok || process.env.VERBOSE) console.log(`${ok ? "ok  " : "FAIL"} ${label}${!ok && detail !== undefined ? ` (got ${JSON.stringify(detail)})` : ""}`);
}

/** Load the stand-in Foundry page with the module started. */
export async function visit(page, query = "") {
  await page.goto(`http://127.0.0.1:${server.address().port}/test/stage.html?${query}`);
  await page.waitForFunction(() => globalThis.ready);
  // sounds start as the overlay is sized, so by the time this resolves one has played or never will
  await page.evaluate(() => {
    globalThis.onScreen = async () => { while (!document.querySelector(".kma")?.style.getPropertyValue("--kma-content-height")) await new Promise(r => setTimeout(r, 10)); await new Promise(r => setTimeout(r, 20)); };
  });
}

export async function newPage(browser, width = 1366, height = 768) {
  const page = await browser.newPage({ viewport: { width, height } });
  page.setDefaultTimeout(10000);
  page.on("pageerror", err => check(`no error on the page: ${err.message}`, false));
  return page;
}

export function finish() {
  server.close();
  console.log(fails ? `${fails} FAILED, ${passes} passed` : `all ${passes} passed`);
  process.exit(fails ? 1 : 0);
}
