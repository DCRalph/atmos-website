import { useEffect } from "react";
import * as SecureStore from "expo-secure-store";
import { useRootNavigationState, useRouter } from "expo-router";

import { useAuth } from "@/lib/auth";

/**
 * Door mode survives the app being closed.
 *
 * A phone at a door gets its app swiped away, killed by iOS for memory, or
 * restarted after a flat battery, and staff should land back on the scanner
 * rather than having to find door mode and the event again with a queue
 * waiting. What is stored is where they were: the picker (`null`) or an
 * event. Leaving door mode on purpose clears it.
 *
 * SecureStore because it is the key-value store already linked into the app,
 * as with the device label; nothing here is secret.
 */
const KEY = "atmos.door.session";

type DoorSession = { eventId: string | null };

/** Remember that this phone is in door mode, at `eventId` or the picker. */
export function saveDoorSession(eventId: string | null): void {
  const session: DoorSession = { eventId };
  void SecureStore.setItemAsync(KEY, JSON.stringify(session)).catch(
    () => undefined,
  );
}

/** Door mode was left on purpose: open on the normal app next time. */
export function clearDoorSession(): void {
  void SecureStore.deleteItemAsync(KEY).catch(() => undefined);
}

/** Only on a cold start: once per run of the app, never on a re-render. */
let restored = false;

/**
 * Put the phone back in door mode if it was there when the app last closed.
 * Called from the tab layout, which is where every launch starts. The door's
 * own gates (staff check, Face ID) still run, so a restored door is no easier
 * to get into than a fresh one.
 *
 * Waits for the session: a signed-out phone stays on the normal app, and the
 * stored door is kept for when somebody signs back in on a later launch.
 */
export function useRestoreDoorSession(): void {
  const router = useRouter();
  const { user, isPending } = useAuth();
  const ready = useRootNavigationState()?.key != null && !isPending;
  const signedIn = user != null;

  useEffect(() => {
    if (!ready || restored) return;
    restored = true;
    if (!signedIn) return;
    void SecureStore.getItemAsync(KEY)
      .then((stored) => {
        if (!stored) return;
        const session = JSON.parse(stored) as DoorSession;
        // The picker first, so closing a restored event lands on it, as it
        // would have before the app closed.
        router.push("/(door)");
        if (session.eventId) {
          router.push({
            pathname: "/(door)/[eventId]/scan",
            params: { eventId: session.eventId },
          });
        }
      })
      .catch(() => undefined);
  }, [ready, signedIn, router]);
}
