"use client";

import { useState } from "react";

import { api } from "~/trpc/react";
import { PersonSheet } from "~/components/door/person-sheet";
import {
  Caption,
  Chips,
  Loading,
  Notice,
  TONE_DOT,
  TONE_TEXT,
  cardClass,
} from "~/components/door/ui";
import { formatTimeAgo } from "~/lib/ticketing/dates";
import {
  denyReasonLabel,
  type DenyReasonValue,
} from "~/lib/ticketing/deny-reasons";
import { scanResultLabel, scanResultTone } from "~/lib/ticketing/scan-results";
import { cn } from "~/lib/utils";

const FILTERS = [
  ["all", "All"],
  ["refused", "Refused"],
  ["overrides", "Overrides"],
  ["notes", "Notes"],
] as const;

type Filter = (typeof FILTERS)[number][0];

/**
 * What has happened on this door.
 *
 * The scan tab's recent list answers "what did I just do" for one phone. This
 * is the question a manager asks instead: what happened across every door in
 * the last ten minutes, and who did it. Rows open the person, because "what
 * happened" is always followed by "and who was that".
 *
 * Polled: this is the screen somebody leaves open on the shelf behind the
 * door, and a feed that only moves when you pull it is not a feed.
 */
export function ActivityFeed({
  eventId,
  admitting,
  denying,
  onAdmit,
  onDeny,
}: {
  eventId: string;
  admitting: boolean;
  denying: boolean;
  onAdmit: (ticketNumber: string) => void;
  onDeny: (ticketId: string, reason: DenyReasonValue, note: string) => void;
}) {
  const [filter, setFilter] = useState<Filter>("all");
  const [openTicketId, setOpenTicketId] = useState<string | null>(null);

  const feed = api.door.activity.useQuery(
    { eventId, filter },
    { enabled: !!eventId, refetchInterval: 10_000 },
  );

  const rows = feed.data ?? [];

  return (
    <div className="space-y-3">
      <Chips options={FILTERS} value={filter} onChange={setFilter} bleed />

      {feed.isPending ? (
        <Loading />
      ) : rows.length === 0 ? (
        <Notice
          title={
            filter === "all" ? "Nothing yet tonight" : "Nothing under that"
          }
          detail="Scans appear here as they happen, from every door."
        />
      ) : (
        <ul className="space-y-2">
          {rows.map((row) => {
            const tone = scanResultTone(row.result);
            const name =
              row.ticket?.attendeeName ?? row.ticket?.ticketNumber ?? null;
            const ticketId = row.ticket?.id;
            return (
              <li key={row.id}>
                <button
                  type="button"
                  disabled={!ticketId}
                  onClick={() => ticketId && setOpenTicketId(ticketId)}
                  className={cn(
                    cardClass,
                    "flex w-full gap-3 p-3 text-left disabled:cursor-default",
                  )}
                >
                  <span
                    aria-hidden
                    className={cn(
                      "mt-1.5 size-2 shrink-0 rounded-full",
                      TONE_DOT[tone],
                    )}
                  />
                  <span className="min-w-0 flex-1 space-y-0.5">
                    <span
                      className={cn(
                        "block truncate text-[15px] font-bold",
                        TONE_TEXT[tone],
                      )}
                    >
                      {scanResultLabel(row.result)}
                      {name ? ` · ${name}` : ""}
                    </span>
                    {row.reason || row.note ? (
                      <Caption className="line-clamp-2">
                        {row.reason ? denyReasonLabel(row.reason) : ""}
                        {row.reason && row.note ? ": " : ""}
                        {row.note ?? ""}
                      </Caption>
                    ) : null}
                    <Caption>
                      {formatTimeAgo(new Date(row.at))}
                      {row.by ? ` · ${row.by}` : ""}
                      {row.device ? ` · ${row.device}` : ""}
                    </Caption>
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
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
