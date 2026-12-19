# Kingmaker Announcements (Foundry VTT module): working notes

Chance's own module for their PF2e Kingmaker table. Foundry v14 and PF2e.

## Layout
- `scripts/styles.js`: every announcement type and ready-made preset, as data. Most changes start here.
- `scripts/announcement.js`: pure logic. `clean()` is the only gate for data from other browsers.
- `scripts/overlay.js`: the queue and what's drawn. `scripts/announce-window.js`: the GM's window.
- `scripts/presets.js`: the GM's saved presets, in one hidden world setting. Keep reading old ones if the shape ever changes.
- `scripts/kingmaker-announcements.js`: settings, sending and receiving, sound, chat, macro, API.

## Facts worth keeping
- **Sending uses `User.query`, not the module socket.** Foundry tells the receiver who really sent a query, and the module socket doesn't. Players may send queries by default, so the `isGM` check in `onQuery` is what stops fakes.
- **The main text's size and the band's height are set in `fit()`.** An empty optional line must never be added to the page, and must leave the band unchanged.
- **Don't put `opacity` or `transform` on `.kma` itself:** it would stop the band's `backdrop-filter` from blurring the map.
- **RPG Numbers' sounds are referenced by path.** Never copy them into this repo.
- Nothing can be judged by ear on this machine. Chance decides on sounds. They have approved all of them, and chose this module's Grand Banner sound over RPG Numbers': leave them alone.
- `place.ogg` and `remember-2.ogg` aren't anyone's default, but Chance wants them kept as choices. Saved settings may point at any file in `sounds/`, so never rename or remove one.
- When a sound changes, give its file a new name: browsers may keep playing an old cached one.

## Working on it
- `npm install` once, then `npm test` (real Chromium and Firefox, about 25 seconds). `VERBOSE=1` lists every check.
- `node test/looks.mjs <folder>` saves screenshots. Set `FOUNDRY_CSS` to a copy of Foundry's `foundry2.css` to see the window as it really looks.
- `tools/package.sh` builds the install zip. `tools/release.sh <x.y.z> "<summary>"` releases: **only when Chance asks.**
- The README is public: first person, with no hostnames or private names. Update it with every user-facing change.
