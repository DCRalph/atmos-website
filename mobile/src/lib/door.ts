import { useRef } from "react";
import * as Haptics from "expo-haptics";

import { api, type RouterOutputs } from "@/lib/api";
import { labelArg, useDeviceLabel } from "@/lib/device-label";

export type DoorGuest = RouterOutputs["door"]["guestList"][number];
type Summary = RouterOutputs["door"]["summary"];

/**
 * The door's shared summary query, polled like the web scanner: on a second
 * door the headcount moves without anything happening on this phone, and a
 * stale number is one staff act on. Every door screen reads this one cache
 * entry, so an optimistic change anywhere shows everywhere.
 */
export function useDoorSummary(eventId: string) {
  return api.door.summary.useQuery(
    { eventId },
    { enabled: !!eventId, refetchInterval: 15_000 },
  );
}

/**
 * The in/out clicker.
 *
 * Optimistic: the count moves on the press, not on the round trip, because on
 * a busy door the next press comes before the answer would. The server's
 * figure is only taken from the last press in flight; an earlier answer would
 * be missing the presses after it and make the number jump back.
 */
export function useHeadcountTap(eventId: string) {
  const utils = api.useUtils();
  const { deviceLabel } = useDeviceLabel();
  const latest = useRef(0);

  const tap = api.door.tapHeadcount.useMutation({
    onMutate: ({ delta }) => {
      const press = ++latest.current;
      utils.door.summary.setData({ eventId }, (old) =>
        old ? shiftInside(old, delta) : old,
      );
      return { press };
    },
    onSuccess: (counts, _input, context) => {
      if (context?.press !== latest.current) return;
      utils.door.summary.setData({ eventId }, (old) =>
        old ? { ...old, ...counts } : old,
      );
    },
    onError: () => {
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
      void utils.door.summary.invalidate({ eventId });
    },
  });

  return (delta: 1 | -1) => {
    void Haptics.impactAsync(
      delta > 0
        ? Haptics.ImpactFeedbackStyle.Medium
        : Haptics.ImpactFeedbackStyle.Light,
    );
    tap.mutate({ eventId, delta, deviceLabel: labelArg(deviceLabel) });
  };
}

function shiftInside(summary: Summary, delta: 1 | -1): Summary {
  return {
    ...summary,
    inside: Math.max(0, summary.inside + delta),
    tappedIn: summary.tappedIn + (delta > 0 ? 1 : 0),
    tappedOut: summary.tappedOut + (delta < 0 ? 1 : 0),
  };
}

/**
 * Ticking guests in, optimistically.
 *
 * The list and the room's count both move on the tap; the server's answer
 * replaces the guest's row when it lands, and a failure puts the old list
 * back. `arrived` and `plusOnesIn` are absolute values, so a retried request
 * or two phones ticking the same person agree instead of undoing each other.
 */
export function useGuestCheckIn(eventId: string) {
  const utils = api.useUtils();

  const mutation = api.door.checkInGuest.useMutation({
    onMutate: async (input) => {
      await utils.door.guestList.cancel({ eventId });
      const before = utils.door.guestList.getData({ eventId });
      const guest = before?.find((row) => row.id === input.guestId);
      if (!before || !guest) return { before };

      const next: DoorGuest = {
        ...guest,
        ...(input.arrived === undefined
          ? {}
          : { arrivedAt: input.arrived ? new Date() : null }),
        ...(input.plusOnesIn === undefined
          ? {}
          : { plusOnesIn: Math.min(input.plusOnesIn, guest.plusOnes) }),
      };
      const change = guestsIn(next) - guestsIn(guest);

      utils.door.guestList.setData({ eventId }, (rows) =>
        rows?.map((row) => (row.id === guest.id ? next : row)),
      );
      utils.door.summary.setData({ eventId }, (old) =>
        old
          ? {
              ...old,
              guestsIn: old.guestsIn + change,
              inside: Math.max(0, old.inside + change),
            }
          : old,
      );
      return { before };
    },
    onSuccess: (guest) => {
      utils.door.guestList.setData({ eventId }, (rows) =>
        rows?.map((row) => (row.id === guest.id ? guest : row)),
      );
    },
    onError: (_error, _input, context) => {
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
      if (context?.before) {
        utils.door.guestList.setData({ eventId }, context.before);
      }
      void utils.door.summary.invalidate({ eventId });
    },
  });

  return {
    /** The named guest themselves, in or back out. */
    setArrived: (guest: DoorGuest, arrived: boolean) => {
      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
      mutation.mutate({ eventId, guestId: guest.id, arrived });
    },
    /** How many of their plus-ones are in. */
    setPlusOnesIn: (guest: DoorGuest, plusOnesIn: number) => {
      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
      mutation.mutate({ eventId, guestId: guest.id, plusOnesIn });
    },
  };
}

/** People in from one guest list row: the guest and their plus-ones. */
export function guestsIn(guest: DoorGuest): number {
  return (guest.arrivedAt ? 1 : 0) + guest.plusOnesIn;
}

/** Whether everybody on a guest list row is in. */
export function guestDone(guest: DoorGuest): boolean {
  return guest.arrivedAt != null && guest.plusOnesIn >= guest.plusOnes;
}

/** Case- and accent-insensitive, so "mere" finds "Merē". */
export function matchesSearch(text: string, query: string): boolean {
  return fold(text).includes(fold(query));
}

function fold(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase();
}
