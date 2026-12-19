# Kingmaker Announcements

Cinematic on-screen announcements for Foundry VTT, made for my table's Pathfinder 2e Kingmaker campaign. When the party wins over an ally, founds a town, or says something an NPC won't forget, I can give it the moment it deserves.

Made for Foundry v14 with the PF2e system.

## The announcements

| Type | What it looks like | For example |
|---|---|---|
| **Grand Banner** | Gold capitals on a dark, misty band across the screen, with optional smaller lines above and below | *For ill or good...* / **The Sootscale Clan has joined the Kingdom** / *Only time will tell...* |
| **Dire News** | The same band in deep red, with the same optional lines | **Unrest grows in the Kingdom** |
| **Place Discovered** | Pale text between two thin lines, with the same optional lines | *You have discovered* / **The Stag Lord's Fort** / *The Greenbelt* |
| **Remembered (Positive)** | A small, quiet line near the top of the screen, with a warm sound | Jubilost liked that |
| **Remembered (Negative)** | The same line, with an uneasy sound | Jubilost will remember that |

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

A preset keeps its sound too. Your presets are listed under **My presets** for that type. To change one, pick it, edit it, and save it under the same name. To remove one, pick it and click the bin next to it.

You can change a ready-made preset the same way, for example to give it its own sound. Yours takes its place, and the bin brings the original back.

### When players arrive at a scene

A scene can announce itself. Open the scene's settings, go to the **Miscellaneous** tab, and click **Choose an Announcement**. The same window opens, with your presets and sounds, starting with the scene's name as a Place Discovered. Click **Use for This Scene**, then save the scene.

It is shown to each player as the scene loads for them, either the first time only or every time. If you change the words, everyone sees it once more, unless you untick that. As a GM, you see it when the scene is the active one, not while you're just looking around.

### Other options

It can also be shown to chosen players only, and recorded in the chat log. Announcements made close together play one after another, and they never block clicks.

## Settings

The GM can change how long announcements stay up. Sounds are chosen in the macro's window, as described below.

Anyone using Foundry's photosensitive mode, or who has asked their system for less motion, gets a plain fade.

## Sounds

Pick a sound from the list in the macro's window, and play it to yourself with the button next to it. Save the announcement as a preset to keep the sound with it. Any sound works for any announcement, and you can use your own files.

**Defaults** opens a window with the sound each type plays when a preset doesn't have its own, and the volume of each type. Each player's own Interface volume applies on top.

### Players who turned their sound down

Announcements follow each player's Interface volume, so someone who turned that down because of the dice could miss them. There are two ways around that, and **Defaults** has a slider for each:

- **Everything** sets a minimum loudness for all announcements. It starts at 0, which is off.
- **"Make sure" ones** sets a higher minimum for announcements with **Make sure they hear this** ticked. The tick is saved with the preset.

For a player whose Interface volume is below the minimum, the announcement plays as if it were at the minimum. Nothing else they hear changes. A player at zero, or who has muted Foundry, still hears nothing. It's polite to tell your players if you use this.

### The list

| Group | Sounds |
|---|---|
| **Triumph** | Victory, War Horns, War Drums, Homecoming |
| **Dread** | Dire Tidings, Sour Gong, The Deep Toll, Doom Horn, Stone Door, Creeping Dread, Cold Wind |
| **Warm** | Warm Note, Rising Strings, Lute, Hearth, Salute |
| **Uneasy** | Low Note, Heartbeats, Low Strings, Three Knocks, Whispers |

All of them are generated from scratch by `tools/make-sounds.mjs`.

If [PF2e RPG Numbers & More](https://github.com/ChasarooniZ/pf2e-rpg-numbers) is active, its two From Software style sounds are on the list too, and one of them is the first default for Dire News. They are played from that module and aren't included here.

## From other macros

```js
const { announce } = game.modules.get("kingmaker-announcements").api;

announce({
  style: "banner", // or "dire", "place", or "rememberGood" and "remember" (positive and negative, with no lines above or below)
  above: "Thanks to your achievements...",
  text: "Kingdom Level 5",
  below: "The Stolen Lands take notice",
  sound: "war-horns", // optional: a file name from the sounds folder; the type's default if left out
  insist: true, // optional: make sure players who turned their sound down hear it
  users: ["Alice"], // optional: user names or IDs; everyone if left out
  chat: true // optional: each type has its own default
});
```

Only a GM can make announcements.

## License and credits

The code and the sounds in `sounds/` are under the [MIT License](LICENSE). The font is [Cinzel](https://github.com/NDISCOVER/Cinzel), under the SIL Open Font License (`fonts/Cinzel-OFL.txt`).
