import { MODULE_ID } from "./styles.js";

/**
 * How loud announcements are for a player who has turned their Interface slider down. The GM sets two minimums, as
 * positions of that slider in percent: one for everything (0 is off), and one for announcements marked `insist`.
 * A player at zero, or who has muted Foundry, always stays silent: that is a choice, not an oversight.
 */
export const LOUDNESS_SETTINGS = { minimumLoudness: 0, insistLoudness: 50 };

export function registerLoudnessSettings() {
  for (const [key, initial] of Object.entries(LOUDNESS_SETTINGS)) {
    game.settings.register(MODULE_ID, key, { scope: "world", config: false, type: Number, default: initial });
  }
}

/** The minimum for an announcement, as a share of full volume. */
export function minimumFor(insist) {
  const [everything, insisted] = Object.keys(LOUDNESS_SETTINGS).map(key => game.settings.get(MODULE_ID, key));
  const slider = insist ? Math.max(everything, insisted) : everything;
  return foundry.audio.AudioHelper.inputToVolume(slider / 100); // Foundry's sliders aren't linear
}

const level = (own, minimum) => (own > 0 ? Math.max(own, minimum) : 0);

/**
 * Play a sound that follows the player's Interface slider, but not below `minimum`.
 * It gets a volume control of its own in place of the Interface one. Raising the sound's volume to make up for a low
 * slider would blast the player if they then turned the slider up.
 * @returns {Promise<Sound>}
 */
export async function playWithMinimum(src, volume, minimum) {
  const context = game.audio.interface, control = context.createGain();
  const follow = own => control.gain.setValueAtTime(level(own, minimum), context.currentTime);
  follow(game.audio.globalMute ? 0 : game.settings.get("core", "globalInterfaceVolume"));
  control.connect(context.destination);

  const hook = Hooks.on("globalInterfaceVolumeChanged", follow); // also called, with 0, when Foundry is muted
  const release = () => { Hooks.off("globalInterfaceVolumeChanged", hook); control.disconnect(); };
  try {
    const sound = new foundry.audio.Sound(src, { context });
    sound.destination = control;
    for (const event of ["end", "stop"]) sound.addEventListener(event, release, { once: true });
    await sound.load();
    await sound.play({ volume });
    return sound;
  } catch (err) {
    release();
    throw err;
  }
}
