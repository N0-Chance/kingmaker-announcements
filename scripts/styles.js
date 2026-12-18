/**
 * Every announcement style, as data. To add a wording, add a line to `wordings`.
 * To add a style, add an entry here, a label in lang/en.json, and a `.kma-<id>` block in the stylesheet.
 *
 * seconds    how long it stays on screen
 * subtitle   whether the style shows a second line
 * chat       whether "Record in chat" starts ticked
 * wordings   prefilled texts; {name} is replaced by whatever the GM types
 */
export const STYLES = {
  banner: {
    seconds: 6.5,
    subtitle: false,
    chat: true,
    wordings: [
      { text: "{name} has joined the Kingdom" },
      { text: "{name} has been founded" },
      { text: "{name} defeated" }
    ]
  },
  milestone: {
    seconds: 6.5,
    subtitle: true,
    chat: true,
    wordings: [
      { text: "Kingdom Level {name}", subtitle: "The Stolen Lands take notice" }
    ]
  },
  dire: {
    seconds: 7,
    subtitle: false,
    chat: true,
    wordings: [
      { text: "{name} has fallen" },
      { text: "Unrest grows in the Kingdom" }
    ]
  },
  place: {
    seconds: 5,
    subtitle: true,
    chat: true,
    wordings: [
      { text: "{name}", subtitle: "" }
    ]
  },
  remember: {
    seconds: 4,
    subtitle: false,
    chat: false,
    wordings: [
      { text: "{name} will remember that" },
      { text: "{name} liked that" },
      { text: "{name} didn't like that" }
    ]
  }
};
