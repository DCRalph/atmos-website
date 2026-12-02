"use client";

import { useEffect, useState } from "react";
import { Hash, Search, X } from "lucide-react";

import { api, type RouterOutputs } from "~/trpc/react";
import { AccessBadge } from "~/components/door/controls";
import { filterGuests, useGuestCheckIn } from "~/components/door/door-state";
import { GuestRow } from "~/components/door/guest-row";
import { PersonSheet } from "~/components/door/person-sheet";
import {
  Caption,
  Chips,
  Loading,
  Pill,
  Sheet,
  SheetLink,
} from "~/components/door/ui";
import { formatTimeAgo } from "~/lib/ticketing/dates";
import type { DenyReasonValue } from "~/lib/ticketing/deny-reasons";
import { isElevated } from "~/lib/ticketing/access-levels";

type TicketRow = RouterOutputs["door"]["doorList"]["rows"][number];
type Filter = "all" | "notArrived" | "arrived";

const FILTERS = [
  ["all", "All"],
  ["notArrived", "To come"],
  ["arrived", "In"],
] as const;

/**
 * A ticket number as printed under the QR: `ATN-4F7K2X-03`, or a lifetime
 * pass's. Anything with letters or digits either side of a dash is worth
 * offering as a straight lookup; the server decides what it actually is.
 */
const TICKET_NUMBER = /^[A-Z0-9]{2,}-[A-Z0-9-]{3,}$/;

/**
 * Find somebody: by name, email, order or ticket number, on the ticket list
 * and the guest list at once.
 *
 * Replaces separate Manual and List tabs, which made staff pick the right tab
 * before they could start typing. It opens over the camera with the keyboard
 * already up. A typed ticket number gets its own row at the top that admits
 * through the scan path, and admitting anybody closes the sheet so the
 * full-screen answer shows on the scanner behind it.
 */
export function FindSheet({
  eventId,
  initialQuery = "",
  admitting,
  denying,
  onAdmit,
  onDeny,
  onClose,
}: {
  eventId: string;
  initialQuery?: string;
  admitting: boolean;
  denying: boolean;
  /** Admit by ticket number through the scan path; the caller shows the answer. */
  onAdmit: (ticketNumber: string) => void;
  onDeny: (ticketId: string, reason: DenyReasonValue, note: string) => void;
  onClose: () => void;
}) {
  const [query, setQuery] = useState(initialQuery);
  const [debounced, setDebounced] = useState(initialQuery.trim());
  const [filter, setFilter] = useState<Filter>("all");
  const [openTicketId, setOpenTicketId] = useState<string | null>(null);

  // The ticket list runs to hundreds of rows on the server; the guest list is
  // already on the phone and filters on every keystroke.
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(query.trim()), 200);
    return () => clearTimeout(timer);
  }, [query]);

  const tickets = api.door.doorList.useInfiniteQuery(
    { eventId, search: debounced, filter, limit: 40 },
    {
      getNextPageParam: (page) => page.nextCursor ?? undefined,
      placeholderData: (previous) => previous,
    },
  );
  const guestList = api.door.guestList.useQuery({ eventId });
  const checkIn = useGuestCheckIn(eventId);

  const typed = query.trim().toUpperCase();
  const asNumber = TICKET_NUMBER.test(typed) ? typed : null;
  const guests = filterGuests(
    guestList.data ?? [],
    query,
    filter === "all" ? "all" : filter === "arrived" ? "in" : "toCome",
  );
  const ticketRows = tickets.data?.pages.flatMap((page) => page.rows) ?? [];
  const empty = !asNumber && guests.length === 0 && ticketRows.length === 0;

  return (
    <Sheet label="Find" onClose={onClose} className="h-full">
      <div className="flex items-center gap-3 px-4 pt-4">
        <form
          className="relative min-w-0 flex-1"
          onSubmit={(event) => {
            event.preventDefault();
            if (asNumber) onAdmit(asNumber);
          }}
        >
          <Search
            className="pointer-events-none absolute top-1/2 left-3.5 size-[18px] -translate-y-1/2 text-white/45"
            aria-hidden
          />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            autoFocus
            placeholder="Name, email or ticket number"
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
            enterKeyHint="go"
            className="h-12 w-full rounded-xl border border-white/20 bg-white/[0.04] pr-10 pl-10 text-[17px] text-white outline-none placeholder:text-white/45 focus:border-white/50"
          />
          {query ? (
            <button
              type="button"
              aria-label="Clear"
              onClick={() => setQuery("")}
              className="absolute top-1/2 right-3 -translate-y-1/2 text-white/45"
            >
              <X className="size-[18px]" aria-hidden />
            </button>
          ) : null}
        </form>
        <SheetLink onClick={onClose}>Done</SheetLink>
      </div>

      <div className="px-4 py-3">
        <Chips options={FILTERS} value={filter} onChange={setFilter} />
      </div>

      <div
        className="min-h-0 flex-1 overflow-y-auto px-4 pb-10"
        onScroll={(event) => {
          const el = event.currentTarget;
          const nearEnd =
            el.scrollTop + el.clientHeight > el.scrollHeight - 400;
          if (nearEnd && tickets.hasNextPage && !tickets.isFetchingNextPage) {
            void tickets.fetchNextPage();
          }
        }}
      >
        {asNumber ? <NumberRow value={asNumber} onAdmit={onAdmit} /> : null}

        {guests.map((guest) => (
          <GuestRow
            key={guest.id}
            guest={guest}
            onArrived={(arrived) => checkIn.setArrived(guest, arrived)}
            onPlusOnesIn={(count) => checkIn.setPlusOnesIn(guest, count)}
          />
        ))}

        {ticketRows.map((ticket) => (
          <TicketItem
            key={ticket.id}
            ticket={ticket}
            admitting={admitting}
            onOpen={() => setOpenTicketId(ticket.id)}
            onAdmit={() => onAdmit(ticket.ticketNumber)}
          />
        ))}

        {empty ? (
          tickets.isPending ? (
            <Loading />
          ) : (
            <Caption className="mt-6 text-center">
              {debounced ? "Nobody matches that." : "Nobody here yet."}
            </Caption>
          )
        ) : null}
      </div>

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
    </Sheet>
  );
}

/** The typed ticket number, ready to look up and admit. */
function NumberRow({
  value,
  onAdmit,
}: {
  value: string;
  onAdmit: (ticketNumber: string) => void;
}) {
  return (
    <div className="flex items-center gap-3 border-b border-white/10 py-2.5">
      <span className="grid size-[38px] shrink-0 place-items-center rounded-full bg-white/10">
        <Hash className="size-4" strokeWidth={2.4} aria-hidden />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate font-mono text-[17px] tracking-wider">
          {value}
        </span>
        <span className="block text-[13px] text-white/45">Ticket number</span>
      </span>
      <RowAction onClick={() => onAdmit(value)}>Look up</RowAction>
    </div>
  );
}

function TicketItem({
  ticket,
  admitting,
  onOpen,
  onAdmit,
}: {
  ticket: TicketRow;
  admitting: boolean;
  onOpen: () => void;
  onAdmit: () => void;
}) {
  const isIn = ticket.admittedAt != null && ticket.departedAt == null;
  return (
    <div className="flex items-center gap-3 border-b border-white/10 py-2.5">
      <button
        type="button"
        onClick={onOpen}
        className="min-w-0 flex-1 space-y-0.5 text-left"
      >
        <span className="block truncate text-[15px] font-semibold">
          {ticket.attendeeName ?? ticket.buyerName ?? "No name given"}
        </span>
        <span className="block truncate text-[13px] text-white/45">
          {ticket.tierName} · {ticket.ticketNumber}
          {ticket.isComp ? " · comp" : ""}
        </span>
        {isElevated(ticket.accessLevel) && (
          <span className="block pt-0.5">
            <AccessBadge level={ticket.accessLevel} size="small" />
          </span>
        )}
        {ticket.denial && !isIn ? (
          <span className="text-danger block truncate text-[13px]">
            Refused {formatTimeAgo(new Date(ticket.denial.at))}
          </span>
        ) : null}
        {ticket.status !== "VALID" ? (
          <span className="text-warning block text-[13px]">
            {ticket.status.toLowerCase()}
          </span>
        ) : null}
      </button>
      {isIn && ticket.admittedAt ? (
        <Pill tone="in">In {formatTimeAgo(new Date(ticket.admittedAt))}</Pill>
      ) : (
        <RowAction onClick={onAdmit} disabled={admitting}>
          Admit
        </RowAction>
      )}
    </div>
  );
}

function RowAction({
  children,
  onClick,
  disabled,
}: {
  children: React.ReactNode;
  onClick: () => void;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className="t-label h-[38px] shrink-0 rounded-full border-2 border-white/20 px-4 text-[10px] active:opacity-70 disabled:opacity-40"
    >
      {children}
    </button>
  );
}
