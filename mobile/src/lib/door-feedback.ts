import {
  createAudioPlayer,
  setAudioModeAsync,
  type AudioPlayer,
} from "expo-audio";
import * as Haptics from "expo-haptics";

/**
 * Sound and haptics for the door: the app's half of the web door's
 * `playFeedback`, with the same three tones (a short high blip for "in", a low
 * double buzz for "already in" or a warning, a long low tone for "no"). A
 * venue is loud and staff are looking at the person, not the phone, so the
 * tone is what actually carries the answer.
 *
 * Silent mode is respected by the audio session rather than checked: in the
 * default (ambient) category iOS mutes these when the ring/silent switch is
 * on, and the haptic still fires either way. They also mix with whatever else
 * is playing rather than stopping it.
 */
export type DoorFeedback = "success" | "warn" | "error";

const SOURCES = {
  success: require("../../assets/sounds/door-success.wav") as number,
  warn: require("../../assets/sounds/door-warn.wav") as number,
  error: require("../../assets/sounds/door-error.wav") as number,
} satisfies Record<DoorFeedback, number>;

const HAPTIC = {
  success: Haptics.NotificationFeedbackType.Success,
  warn: Haptics.NotificationFeedbackType.Warning,
  error: Haptics.NotificationFeedbackType.Error,
} satisfies Record<DoorFeedback, Haptics.NotificationFeedbackType>;

/** Loaded on first use and kept, so a scan never waits on a file. */
let players: Record<DoorFeedback, AudioPlayer> | null = null;

function loadPlayers(): Record<DoorFeedback, AudioPlayer> {
  if (players) return players;
  void setAudioModeAsync({
    playsInSilentMode: false,
    interruptionMode: "mixWithOthers",
  }).catch(() => undefined);
  players = {
    success: createAudioPlayer(SOURCES.success),
    warn: createAudioPlayer(SOURCES.warn),
    error: createAudioPlayer(SOURCES.error),
  };
  return players;
}

/** Warms the players up, so the first scan of the night is not silent. */
export function preloadDoorFeedback(): void {
  try {
    loadPlayers();
  } catch {
    // Sound is a nicety; a phone that refuses must not break the door.
  }
}

/** The answer, felt and heard. */
export async function doorFeedback(kind: DoorFeedback): Promise<void> {
  try {
    const player = loadPlayers()[kind];
    // Rewound each time, so two scans in a row both sound.
    void player.seekTo(0).then(() => player.play());
  } catch {
    // As above: never let a sound get in the way of a scan.
  }
  await Haptics.notificationAsync(HAPTIC[kind]).catch(() => undefined);
}
