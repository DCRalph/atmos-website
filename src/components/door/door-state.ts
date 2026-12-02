"use client";

import { useRef } from "react";
import { toast } from "sonner";

import { api, type RouterOutputs } from "~/trpc/react";

/**
 * The door's shared state hooks, the web halves of the app's `@/lib/door`.
 * Every door screen reads one summary cache entry, so an optimistic change
 * anywhere (a guest ticked, someone tapped out) shows everywhere at once.
 */

export type DoorGuest = RouterOutputs["door"]["guestList"][number];
type Summary = RouterOutputs["door"]["summary"];

/**
 * The summary, polled: on a second door the headcount moves without anything
 * happening on this phone, and a stale number is one staff act on.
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
export function useHeadcountTap(eventId: string, deviceLabel: string) {
  const utils = api.useUtils();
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
      if (context.press !== latest.current) return;
      utils.door.summary.setData({ eventId }, (old) =>
        old ? { ...old, ...counts } : old,
      );
    },
    onError: (error) => {
      toast.error(error.message);
      void utils.door.summary.invalidate({ eventId });
    },
  });

  return (delta: 1 | -1) =>
    tap.mutate({ eventId, delta, deviceLabel: deviceLabel || undefined });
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
    onError: (error, _input, context) => {
      toast.error(error.message);
      if (context?.before) {
        utils.door.guestList.setData({ eventId }, context.before);
      }
      void utils.door.summary.invalidate({ eventId });
    },
  });

  return {
    /** The named guest themselves, in or back out. */
    setArrived: (guest: DoorGuest, arrived: boolean) =>
      mutation.mutate({ eventId, guestId: guest.id, arrived }),
    /** How many of their plus-ones are in. */
    setPlusOnesIn: (guest: DoorGuest, plusOnesIn: number) =>
      mutation.mutate({ eventId, guestId: guest.id, plusOnesIn }),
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
  return value.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
}

/** The guests a search and a filter leave, shared by Guests and Find. */
export function filterGuests(
  guests: readonly DoorGuest[],
  search: string,
  show: "all" | "in" | "toCome",
): DoorGuest[] {
  const needle = search.trim();
  return guests.filter(
    (guest) =>
      (!needle ||
        matchesSearch(guest.name, needle) ||
        (guest.note ? matchesSearch(guest.note, needle) : false)) &&
      (show === "all" ||
        (show === "in" ? guest.arrivedAt != null : !guestDone(guest))),
  );
}
