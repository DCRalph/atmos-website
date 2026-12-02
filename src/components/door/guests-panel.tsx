"use client";

import { useState } from "react";
import { Plus, Search } from "lucide-react";

import { api } from "~/trpc/react";
import { Button } from "~/components/site/ui";
import {
  filterGuests,
  useGuestCheckIn,
  type DoorGuest,
} from "~/components/door/door-state";
import { GuestRow } from "~/components/door/guest-row";
import { GuestSheet } from "~/components/door/guest-sheet";
import {
  Caption,
  Chips,
  Loading,
  Notice,
  fieldClass,
} from "~/components/door/ui";
import { cn } from "~/lib/utils";

type Filter = "toCome" | "in" | "all";

/**
 * The guest list: names, and how many each can bring.
 *
 * Built for ticking people off as fast as they reach the front: the whole list
 * is on the phone, so search narrows on every keystroke, and a tap on the
 * circle checks somebody in without a confirm step. "To come" is the default
 * view, so the list shrinks as the night goes on and a checked-in name drops
 * out of the way. Long-press a name (or right-click it) to edit or remove it.
 */
export function GuestsPanel({ eventId }: { eventId: string }) {
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<Filter>("toCome");
  const [editing, setEditing] = useState<DoorGuest | "new" | null>(null);

  const list = api.door.guestList.useQuery(
    { eventId },
    // Other doors tick people off too; a name ticked at the side door should
    // not look like it is still to come here for long.
    { refetchInterval: 15_000 },
  );
  const checkIn = useGuestCheckIn(eventId);

  const guests = list.data ?? [];
  const people = guests.reduce((sum, guest) => sum + 1 + guest.plusOnes, 0);
  const peopleIn = guests.reduce(
    (sum, guest) => sum + (guest.arrivedAt ? 1 : 0) + guest.plusOnesIn,
    0,
  );
  const shown = filterGuests(guests, search, filter);

  return (
    <div className="pb-20">
      <div className="space-y-3 pb-2">
        <div className="relative">
          <Search
            className="pointer-events-none absolute top-1/2 left-3.5 size-[18px] -translate-y-1/2 text-white/45"
            aria-hidden
          />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search guests"
            autoComplete="off"
            className={cn(fieldClass, "border-white/20 pl-10 text-[17px]")}
          />
        </div>
        <div className="flex items-center justify-between gap-3">
          <Chips
            value={filter}
            onChange={setFilter}
            className="min-w-0 flex-1"
            options={[
              ["toCome", "To come"],
              ["in", "In"],
              ["all", `All ${guests.length}`],
            ]}
          />
          <Caption className="shrink-0 tabular-nums">
            {peopleIn} of {people} in
          </Caption>
        </div>
      </div>

      {list.isPending ? (
        <Loading />
      ) : guests.length === 0 ? (
        <Notice
          title="No guests yet"
          detail="Add names here as they come in, with how many each can bring."
        />
      ) : shown.length === 0 ? (
        <Caption className="mt-6 text-center">
          {search.trim()
            ? "Nobody on the list matches that."
            : filter === "toCome"
              ? "Everybody on the list is in."
              : "Nobody checked in yet."}
        </Caption>
      ) : (
        shown.map((guest) => (
          <GuestRow
            key={guest.id}
            guest={guest}
            onArrived={(arrived) => checkIn.setArrived(guest, arrived)}
            onPlusOnesIn={(count) => checkIn.setPlusOnesIn(guest, count)}
            onLongPress={() => setEditing(guest)}
          />
        ))
      )}

      <div className="fixed inset-x-0 bottom-0 z-20 px-4 pb-[calc(env(safe-area-inset-bottom)+0.5rem)]">
        <div className="mx-auto max-w-lg">
          <Button className="w-full" onClick={() => setEditing("new")}>
            <Plus className="size-4" aria-hidden />
            Add a guest
          </Button>
        </div>
      </div>

      {editing ? (
        <GuestSheet
          eventId={eventId}
          guest={editing === "new" ? undefined : editing}
          onClose={() => setEditing(null)}
        />
      ) : null}
    </div>
  );
}
