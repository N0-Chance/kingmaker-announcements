# Kingmaker Announcements

Cinematic on-screen announcements for Foundry VTT, made for my table's Pathfinder 2e Kingmaker campaign. When the party wins over an ally, founds a town, or says something an NPC won't forget, I can give it the moment it deserves.

Made for Foundry v14 with the PF2e system.

## The announcements

| Type | What it looks like | For example |
|---|---|---|
| **Grand Banner** | Gold capitals on a dark, misty band across the screen, with optional smaller lines above and below | *For ill or good...* / **The Sootscale Clan has joined the Kingdom** / *Only time will tell...* |
| **Dire News** | The same band in deep red, with the same optional lines | **Unrest grows in the Kingdom** |
| **Place Discovered** | Pale text between two thin lines, with the same optional lines | *You have discovered* / **The Stag Lord's Fort** / *The Greenbelt* |
| **Remembered** | A small, quiet line near the top of the screen | Jubilost will remember that |

## Installation

This module isn't listed in Foundry's package browser, so searching for it there won't find it. Install it with its manifest URL instead:

1. On Foundry's setup screen, open **Add-on Modules** and click **Install Module**.
2. Paste this into the **Manifest URL** box at the bottom, then click **Install**:
   ```
   https://github.com/N0-Chance/kingmaker-announcements/releases/latest/download/module.json
   ```
3. Open your world, go to **Manage Modules** in the settings, and turn on **Kingmaker Announcements**.

Updates work as usual: Foundry's update button gets new versions from here.

## Using it

1. The first time I load a world with the module on, it adds an **Announce** macro to the Macros folder. Drag it to the hotbar.
2. Run the macro, pick a type and a preset, and type a name to go into it. With one token selected, its name is filled in. If players can't see that name, a warning says so.
3. Change any of the text. Optional lines left empty take up no space.
4. **Preview** shows it only to you. **Announce** shows it to the table.

### Presets

Each type has a few ready-made presets. To add one, set up an announcement the way you like it and click **Save as Preset**. If it has a name in it, you can choose to be asked for a new name each time, so "Jubilost owes you one" can become "Linzi owes you one" later.

Your presets are listed under **My presets** for that type. To change one, pick it, edit it, and save it under the same name. To remove one, pick it and click the bin next to it.

### Other options

It can also be shown to chosen players only, and recorded in the chat log. Announcements made close together play one after another, and they never block clicks.

## Settings

The GM can change how long announcements stay up, and the sound and volume of each type. Each player's own Interface volume applies too.

Anyone using Foundry's photosensitive mode, or who has asked their system for less motion, gets a plain fade.

## Sounds

These come with the module. To use one for any type, put its path in that type's sound setting, or browse to it. Leave the setting blank for the standard sound.

| File | What it sounds like | Standard for |
|---|---|---|
| `modules/kingmaker-announcements/sounds/victory.ogg` | A deep gong under a rising choir | Grand Banner |
| `modules/kingmaker-announcements/sounds/dire.ogg` | Its dark twin | Dire News, without RPG Numbers |
| `modules/kingmaker-announcements/sounds/place-2.ogg` | A great low gong with a sour note in it | Place Discovered |
| `modules/kingmaker-announcements/sounds/place.ogg` | A deep *DOOooonnn* that darkens as it fades | |
| `modules/kingmaker-announcements/sounds/remember.ogg` | A dark pull into one low, muted note | Remembered |
| `modules/kingmaker-announcements/sounds/remember-2.ogg` | Two slow heartbeats and a breath | |

All of them are generated from scratch by `tools/make-sounds.mjs`.

If [PF2e RPG Numbers & More](https://github.com/ChasarooniZ/pf2e-rpg-numbers) is active, Dire News uses its From Software style sound instead. It is played from that module and isn't included here. Turn off **Use RPG Numbers sound for Dire News** in the settings to use `dire.ogg`.

## From other macros

```js
const { announce } = game.modules.get("kingmaker-announcements").api;

announce({
  style: "banner", // or "dire", "place", "remember" (which has no lines above or below)
  above: "Thanks to your achievements...",
  text: "Kingdom Level 5",
  below: "The Stolen Lands take notice",
  users: ["Alice"], // optional: user names or IDs; everyone if left out
  chat: true // optional: each type has its own default
});
```

Only a GM can make announcements.

## License and credits

The code and the sounds in `sounds/` are under the [MIT License](LICENSE). The font is [Cinzel](https://github.com/NDISCOVER/Cinzel), under the SIL Open Font License (`fonts/Cinzel-OFL.txt`).
