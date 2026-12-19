# Kingmaker Announcements (Foundry VTT module): working notes

Chance's own module for their PF2e Kingmaker table. Foundry v14 and PF2e.

## Layout
- `scripts/styles.js`: every announcement type and ready-made preset, as data. Most changes start here.
- `scripts/announcement.js`: pure logic. `clean()` is the only gate for data from other browsers.
- `scripts/overlay.js`: the queue and what's drawn. `scripts/announce-window.js`: the GM's window.
- `scripts/sounds.js`: the sound list and which file gets played. `scripts/sound-chooser.js`: the dropdown with its play button, used in both windows. `scripts/sound-window.js`: the defaults for each type. `scripts/dom.js`: form helpers.
- `scripts/scene.js`: announcements kept on a scene and shown on arrival, and their section in the scene's settings.
- `scripts/loudness.js`: the minimum loudness for players who turned Interface down. `insist` in the code is "Make sure they hear this" on screen.
- `scripts/presets.js`: the GM's saved presets, in one hidden world setting. One with a ready-made preset's name stands in for it until deleted. Keep reading old ones if the shape ever changes.
- `scripts/kingmaker-announcements.js`: settings, sending and receiving, sound, chat, macro, API.

## Facts worth keeping
- **Sending uses `User.query`, not the module socket.** Foundry tells the receiver who really sent a query, and the module socket doesn't. Players may send queries by default, so the `isGM` check in `onQuery` is what stops fakes.
- **The main text's size and the band's height are set in `fit()`.** An empty optional line must never be added to the page, and must leave the band unchanged.
- **Don't put `opacity` or `transform` on `.kma` itself:** it would stop the band's `backdrop-filter` from blurring the map.
- **RPG Numbers' sounds are referenced by path.** Never copy them into this repo.
- **Never make up for a low slider by raising a sound's own volume:** if the player then turns the slider up, it blasts them. `playWithMinimum()` gives the sound its own volume control instead. Checked on 2026-12-18 against Foundry's real `Sound` class in both browsers. A player at zero or muted must stay silent.
- **`canvasReady` isn't arriving at a scene.** Foundry also fires it on redraws and level changes, so `scene.js` compares scene IDs.
- **What's on a scene is a copy, not a link to a preset:** changing the preset later doesn't change the scene.
- Nothing can be judged by ear on this machine. Chance decides on sounds. They have approved `victory`, `dire`, `place`, `place-2`, `remember` and `remember-2`: leave those alone. Their taste: weight, darkness, something slightly wrong. Not holy, cheerful, or like a phone notification.
- **Never rename or remove a sound:** worlds remember its ID, which is also its file name. To add one, add it to `tools/make-sounds.mjs`, the groups in `scripts/sounds.js`, and `KMA.Sounds.Names`.
- `tools/make-sounds.mjs <name>` makes only the named ones. Every run changes the file slightly, so don't remake the others.
- **The two Remembered types share one look.** The negative one keeps the ID `remember`, because worlds have settings and presets under it. The positive one is `rememberGood`.
- When a sound changes, give its file a new name: browsers may keep playing an old cached one.

## Working on it
- `npm install` once, then `npm test` (real Chromium and Firefox, about 30 seconds). `VERBOSE=1` lists every check.
- `node test/looks.mjs <folder>` saves screenshots. Set `FOUNDRY_CSS` to a copy of Foundry's `foundry2.css` to see the window as it really looks.
- `tools/package.sh` builds the install zip. `tools/release.sh <x.y.z> "<summary>"` releases: **only when Chance asks.**
- The README is public: first person, with no hostnames or private names. Update it with every user-facing change.
