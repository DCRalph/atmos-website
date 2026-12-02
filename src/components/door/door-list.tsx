"use client";

import { useEffect, useState } from "react";
import { Search } from "lucide-react";

import { api } from "~/trpc/react";
import { Button } from "~/components/site/ui";
import {
  Caption,
  Chips,
  Loading,
  Notice,
  Pill,
  cardClass,
  fieldClass,
} from "~/components/door/ui";
import { cn } from "~/lib/utils";
import { formatTimeAgo } from "~/lib/ticketing/dates";
import type { DenyReasonValue } from "~/lib/ticketing/deny-reasons";
import { PersonSheet } from "~/components/door/person-sheet";
import { AccessBadge } from "~/components/door/controls";
import { isElevated } from "~/lib/ticketing/access-levels";
import { denyReasonLabel } from "~/lib/ticketing/deny-reasons";

/**
 * The door list.
 *
 * Everyone holding a ticket, searchable, admittable — for the person who
 * arrives with a dead phone, or a name on the guest list and nothing else.
 * With the search box empty this is the whole list, paged rather than cut off
 * at an arbitrary number, because "who's coming tonight" is a question staff
 * ask as often as "is this ticket real".
 *
 * Admitting is handed back to the page rather than done here, so it runs the
 * identical path as a scan — same duplicate check, same full-screen result,
 * same deny and override controls. A silent "Admit" that gives no answer is
 * how somebody walks in on a ticket that was already used.
 */
export function DoorList({
  eventId,
  initialSearch = "",
  admitting,
  denying,
  onAdmit,
  onDeny,
}: {
  eventId: string;
  /** A name carried over from a scan result's "Find them on the list". */
  initialSearch?: string;
  admitting: boolean;
  denying: boolean;
  onAdmit: (ticketNumber: string) => void;
  onDeny: (ticketId: string, reason: DenyReasonValue, note: string) => void;
}) {
  const [openTicketId, setOpenTicketId] = useState<string | null>(null);
  const [search, setSearch] = useState(initialSearch);
  const [debounced, setDebounced] = useState(initialSearch.trim());
  const [filter, setFilter] = useState<
    "all" | "notArrived" | "arrived" | "denied"
  >("all");

  // A door list can be several hundred rows; re-querying on every keystroke of
  // a name typed at arm's length is a lot of round trips for no benefit.
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(search.trim()), 250);
    return () => clearTimeout(timer);
  }, [search]);

  const list = api.door.doorList.useInfiniteQuery(
    { eventId, search: debounced, filter },
    {
      enabled: !!eventId,
      getNextPageParam: (page) => page.nextCursor ?? undefined,
    },
  );

  const rows = list.data?.pages.flatMap((page) => page.rows) ?? [];
  const total = list.data?.pages[0]?.total ?? 0;

  return (
    <div className="space-y-3">
      <div className="relative">
        <Search
          className="pointer-events-none absolute top-1/2 left-4 size-4 -translate-y-1/2 text-white/40"
          aria-hidden
        />
        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Name, email or order number"
          className={cn(fieldClass, "pl-10")}
          autoComplete="off"
          type="search"
        />
      </div>

      <div className="flex items-center justify-between gap-3">
        {/* Four states rather than one toggle: "who is still to come" and "who
            did we turn away" are different questions. "Arrived" rather than
            "In": the filter is a scan-level `some`, so it catches everyone who
            has come through at some point, including whoever has since left. */}
        <Chips
          value={filter}
          onChange={setFilter}
          options={[
            ["all", "All"],
            ["notArrived", "To come"],
            ["arrived", "Arrived"],
            ["denied", "Refused"],
          ]}
        />

        {!list.isPending && (
          <Caption className="shrink-0 tabular-nums">
            {rows.length < total ? `${rows.length} of ${total}` : `${total}`}
          </Caption>
        )}
      </div>

      {list.isPending ? (
        <Loading />
      ) : rows.length === 0 ? (
        <Notice
          title={
            debounced
              ? "Nobody matches that"
              : filter === "notArrived"
                ? "Everyone is already in"
                : filter === "denied"
                  ? "Nobody has been refused"
                  : filter === "arrived"
                    ? "Nobody scanned in yet"
                    : "No tickets sold yet"
          }
        />
      ) : (
        <ul className="space-y-2">
          {rows.map((row) => (
            <li
              key={row.id}
              className={cn(cardClass, "flex items-center gap-3 px-4 py-3")}
            >
              {/* The row opens the person; the button on the right is the
                  fast path for the common case. */}
              <button
                type="button"
                onClick={() => setOpenTicketId(row.id)}
                className="min-w-0 flex-1 space-y-0.5 text-left"
              >
                <span className="block truncate text-[15px] font-semibold">
                  {row.attendeeName ?? row.buyerName ?? "No name given"}
                </span>
                <span className="block truncate text-[13px] text-white/45">
                  {row.tierName} · {row.ticketNumber}
                  {row.isComp ? " · comp" : ""}
                </span>
                {/* Grouped by whoever brought them, which is how a manager
                    scanning the list thinks about a guest list. */}
                {row.invitedByName && (
                  <span className="block truncate text-[13px] text-white/45">
                    Invited by {row.invitedByName}
                  </span>
                )}
                {isElevated(row.accessLevel) && (
                  <span className="block pt-0.5">
                    <AccessBadge level={row.accessLevel} size="small" />
                  </span>
                )}
                {row.admittedAt && (
                  <span className="text-success block text-[13px]">
                    In {formatTimeAgo(new Date(row.admittedAt))}
                    {row.admittedDevice ? ` · ${row.admittedDevice}` : ""}
                  </span>
                )}
                {/* They were in and somebody marked them out. Said plainly,
                    because on a row it looks identical to "not arrived" and
                    means the opposite. */}
                {row.departedAt && (
                  <span className="text-info block text-[13px]">
                    Left {formatTimeAgo(new Date(row.departedAt))}
                    {row.departedDevice ? ` · ${row.departedDevice}` : ""}
                  </span>
                )}
                {/* Only when the refusal is the last word. The reason is the
                    whole point: "refused" with no why is what staff end up
                    arguing about. */}
                {row.denial && (
                  <span className="text-danger block text-[13px]">
                    Refused {formatTimeAgo(new Date(row.denial.at))} ·{" "}
                    {denyReasonLabel(row.denial.reason)}
                    {row.denial.note ? `: ${row.denial.note}` : ""}
                  </span>
                )}
                {row.status !== "VALID" && (
                  <span className="text-warning block text-[13px]">
                    {row.status.toLowerCase()}
                  </span>
                )}
              </button>

              {row.admittedAt ? (
                <Pill tone="in">In</Pill>
              ) : (
                <Button
                  variant="outline"
                  size="sm"
                  disabled={admitting}
                  onClick={() => onAdmit(row.ticketNumber)}
                >
                  {row.departedAt ? "Back in" : "Admit"}
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}

      {list.hasNextPage && (
        <Button
          variant="outline"
          className="w-full"
          onClick={() => void list.fetchNextPage()}
          disabled={list.isFetchingNextPage}
        >
          {list.isFetchingNextPage
            ? "Loading…"
            : `Show more (${total - rows.length} to go)`}
        </Button>
      )}

      {openTicketId && (
        <PersonSheet
          eventId={eventId}
          ticketId={openTicketId}
          admitting={admitting}
          denying={denying}
          onClose={() => setOpenTicketId(null)}
          onAdmit={(ticketNumber) => {
            setOpenTicketId(null);
            onAdmit(ticketNumber);
          }}
          onDeny={(ticketId, reason, note) => {
            setOpenTicketId(null);
            onDeny(ticketId, reason, note);
          }}
        />
      )}
    </div>
  );
}
