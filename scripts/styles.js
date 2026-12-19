export const MODULE_ID = "kingmaker-announcements";

/**
 * Every announcement style, as data. To add a ready-made preset, add a line to `presets`.
 * To add a style, add an entry here, its labels in lang/en.json, and a `.kma-<id>` block in the stylesheet.
 *
 * look          the style in the stylesheet it shares, if not its own
 * seconds       how long it stays on screen
 * above, below  whether the style has an optional smaller line there
 * chat          whether "Record in chat" starts ticked
 * sounds        its standard sound: the first of these that is available (IDs from sounds.js)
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
    sounds: ["victory"],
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
    sounds: ["rpg-death", "dire"],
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
    sounds: ["place-2"],
    volume: 80,
    presets: [
      { label: "Just the name", text: "{name}" }
    ]
  },
  rememberGood: {
    look: "remember",
    seconds: 4,
    above: false,
    below: false,
    chat: false,
    sounds: ["warm-note"],
    volume: 70,
    presets: [
      { text: "{name} will remember that" },
      { text: "{name} liked that" }
    ]
  },
  // The negative one. Until 0.4.0 it was the only "remember", so worlds have settings and presets under this ID.
  remember: {
    seconds: 4,
    above: false,
    below: false,
    chat: false,
    sounds: ["remember"],
    volume: 70,
    presets: [
      { text: "{name} will remember that" },
      { text: "{name} didn't like that" }
    ]
  }
};

/** The name a style goes by in the stylesheet. */
export const lookOf = style => STYLES[style].look ?? style;
