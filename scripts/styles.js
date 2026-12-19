export const MODULE_ID = "kingmaker-announcements";

const RPG_NUMBERS = { module: "pf2e-rpg-numbers", path: "modules/pf2e-rpg-numbers/resources/sounds" };
const OWN_SOUNDS = `modules/${MODULE_ID}/sounds`;

/**
 * Every announcement style, as data. To add a ready-made preset, add a line to `presets`.
 * To add a style, add an entry here, its labels in lang/en.json, and a `.kma-<id>` block in the stylesheet.
 *
 * seconds       how long it stays on screen
 * above, below  whether the style has an optional smaller line there
 * chat          whether "Record in chat" starts ticked
 * sound         the module's own sound; `borrowed` is played instead while the module it belongs to is active
 * volume        starting volume in percent
 * presets       ready-made texts; {name} marks where the name goes, and `label` is only needed if the text is unclear
 *               (the GM's own saved presets have the same shape, see presets.js)
 */
export const STYLES = {
  banner: {
    seconds: 6.5,
    above: true,
    below: true,
    chat: true,
    sound: `${OWN_SOUNDS}/victory.ogg`,
    borrowed: { module: RPG_NUMBERS.module, src: `${RPG_NUMBERS.path}/eldenRingVictoryReverb.ogg` },
    volume: 100,
    presets: [
      { text: "{name} has joined the Kingdom" },
      { text: "{name} has been founded" },
      { text: "{name} defeated" },
      { text: "Kingdom Level {name}", above: "Thanks to your achievements...", below: "The Stolen Lands take notice" }
    ]
  },
  dire: {
    seconds: 7,
    above: true,
    below: true,
    chat: true,
    sound: `${OWN_SOUNDS}/dire.ogg`,
    borrowed: { module: RPG_NUMBERS.module, src: `${RPG_NUMBERS.path}/eldenRingDeath.ogg` },
    volume: 60,
    presets: [
      { text: "{name} has fallen" },
      { text: "Unrest grows in the Kingdom" }
    ]
  },
  place: {
    seconds: 5,
    above: true,
    below: true,
    chat: true,
    sound: `${OWN_SOUNDS}/discovery.ogg`,
    volume: 80,
    presets: [
      { label: "Just the name", text: "{name}" }
    ]
  },
  remember: {
    seconds: 4,
    above: false,
    below: false,
    chat: false,
    sound: `${OWN_SOUNDS}/chime.ogg`,
    volume: 70,
    presets: [
      { text: "{name} will remember that" },
      { text: "{name} liked that" },
      { text: "{name} didn't like that" }
    ]
  }
};
