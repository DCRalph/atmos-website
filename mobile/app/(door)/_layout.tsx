import { useEffect } from "react";
import { Stack } from "expo-router";
import { useKeepAwake } from "expo-keep-awake";

import { clearDoorSession } from "@/lib/door-session";

import { BiometricGate } from "@/lib/biometrics";
import { StaffGate } from "@/components/staff-gate";
import { colors } from "@/lib/theme";

/**
 * Door mode.
 *
 * The screen is kept awake for the whole session — a scanner that sleeps
 * between arrivals is one somebody has to wake with wet hands while a queue
 * builds. That is one of the things the web door simply cannot do.
 *
 * The Stripe Terminal provider used to live here. It now sits at the app root
 * (`src/components/providers.tsx`), because Apple's checklist 1.5 asks for the
 * reader to be warmed up at launch rather than when somebody walks into door
 * mode — by then the queue has already formed.
 *
 * The two gates do live here. `StaffGate` keeps the whole area, Tap to Pay
 * screens included, off a punter's phone however they arrived — the server
 * refuses the calls regardless, but a customer should not be able to find out
 * the internal tooling exists. `BiometricGate` is the reason biometrics were
 * added at all: a handset put down on a bar is one tap from the guest list and
 * the card reader.
 */
/**
 * The picker, under an event restored after the app closed (see
 * `door-session.ts`). Only loaded when a navigation asks for it with
 * `withAnchor`, so Tap to Pay screens opened from elsewhere still come back to
 * where they were opened from.
 */
export const unstable_settings = { anchor: "index" };

export default function DoorLayout() {
  useKeepAwake();

  // This layout only unmounts when door mode is left on purpose ("Leave door
  // mode", or the staff gate sending somebody out). An app killed in the
  // background never runs this, which is what lets the door come back.
  useEffect(() => clearDoorSession, []);

  return (
    <StaffGate role="staff">
      <BiometricGate>
        <Stack
          screenOptions={{
            headerShown: false,
            contentStyle: { backgroundColor: colors.bg },
          }}
        >
          {/* No swipe back out of an event: an edge swipe while reaching
              for the clicker would drop staff out of the scanner mid-queue.
              The header's close button is the way out. */}
          <Stack.Screen name="[eventId]" options={{ gestureEnabled: false }} />
        </Stack>
      </BiometricGate>
    </StaffGate>
  );
}
