// Screenshots and checks every style in real browsers.
// Run with: node test/looks.mjs [output folder]    (see test/harness.mjs for Playwright)
import { mkdir } from "node:fs/promises";
import path from "node:path";
import { browsers, check, finish, newPage, visit } from "./harness.mjs";

const out = path.resolve(process.argv[2] ?? "dist/looks");
await mkdir(out, { recursive: true });

const LONG = "The Honorable and Ancient Brotherhood of the Sootscale Clan and All of Its Many Cousins";
const shots = {
  "banner": { style: "banner", text: "The Sootscale Clan has joined the Kingdom", above: "", below: "" },
  "banner-lines": { style: "banner", above: "For ill or good...", text: "The Sootscale Clan has joined the Kingdom", below: "Only time will tell..." },
  "banner-level": { style: "banner", above: "Thanks to your achievements...", text: "Kingdom Level 5", below: "The Stolen Lands take notice" },
  "banner-top-only": { style: "banner", above: "For ill or good...", text: "Kingdom Level 5" },
  "banner-long": { style: "banner", text: `${LONG} has joined the Kingdom` },
  "banner-long-lines": { style: "banner", above: LONG, text: `${LONG} has joined the Kingdom`, below: LONG },
  "dire": { style: "dire", text: "Unrest grows in the Kingdom" },
  "dire-lines": { style: "dire", above: "Word spreads from the south...", text: "Unrest grows in the Kingdom", below: "The people look to you" },
  "place-lines": { style: "place", above: "You have discovered", text: "The Stag Lord's Fort", below: "The Greenbelt" },
  "place": { style: "place", text: "The Stag Lord's Fort", below: "The Greenbelt" },
  "place-long": { style: "place", text: LONG },
  "remember-good": { style: "rememberGood", text: "Jubilost liked that" },
  "remember": { style: "remember", text: "Jubilost will remember that" },
  "remember-long": { style: "remember", text: `${LONG} will remember that` }
};

async function shoot(browser, browserName, [width, height], map) {
  const page = await newPage(browser, width, height);
  const bandHeights = {};
  for (const [name, announcement] of Object.entries(shots)) {
    const at = `${browserName} ${width} ${map} ${name}`;
    await visit(page, `map=${map}`);
    await page.evaluate(a => { overlay.enqueue(a); }, announcement);
    await page.waitForFunction(() => document.querySelector(".kma")?.style.getPropertyValue("--kma-content-height"));
    const state = await page.evaluate(() => {
      // hold every animation at the middle of its run, so the picture doesn't depend on timing
      for (const a of document.getAnimations()) { a.pause(); a.currentTime = a.effect.getComputedTiming().duration * 0.5; }
      const box = selector => document.querySelector(selector).getBoundingClientRect().toJSON();
      return { font: document.fonts.check("600 40px Cinzel"), text: box(".kma-text"), content: box(".kma-content"), band: box(".kma-band"), lines: document.querySelectorAll(".kma-line").length };
    });
    bandHeights[name] = state.band.height;
    check(`${at}: font loaded`, state.font);
    check(`${at}: text is on screen`, state.text.left >= 0 && state.text.right <= width && state.content.top >= 0 && state.content.bottom <= height, state);
    check(`${at}: only filled-in lines are added`, state.lines === [announcement.above, announcement.below].filter(Boolean).length, state.lines);
    if (announcement.style === "banner" || announcement.style === "dire") {
      check(`${at}: text sits inside the dark part of the band`, state.content.height <= state.band.height * 0.5, state);
    }
    await page.screenshot({ path: path.join(out, `${browserName}-${width}-${map}-${name}.png`) });
    await page.mouse.click(width * 0.4, height / 2);
    check(`${at}: clicks pass through`, await page.evaluate(() => globalThis.clicks) === 1);
  }
  check(`${browserName} ${width}: empty lines leave the band as it was`, bandHeights.banner === bandHeights.dire, bandHeights);
  await page.close();
}

await Promise.all(Object.entries(browsers).map(async ([browserName, launch]) => {
  const browser = await launch();
  await Promise.all([[1920, 1080], [1366, 768]].flatMap(size => ["bright", "dark"].map(map => shoot(browser, browserName, size, map))));
  await browser.close();
}));
finish();
