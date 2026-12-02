"use client";

import { useState } from "react";
import { toast } from "sonner";

import { api, type RouterOutputs } from "~/trpc/react";
import { ExceptionAction, SafeAction } from "~/components/door/controls";
import { PersonSheet } from "~/components/door/person-sheet";
import { playFeedback } from "~/components/door/feedback";
import { TONE_DOT } from "~/components/door/ui";
import {
  denyReasonLabel,
  type DenyReasonValue,
} from "~/lib/ticketing/deny-reasons";
import { scanResultShort, scanResultTone } from "~/lib/ticketing/scan-results";

type Scan = RouterOutputs["door"]["recentScans"][number];

/**
 * The last three scans, in the glass panel under the camera.
 *
 * Two jobs. It answers "did that go through?" without leaving the scanner, and
 * it is where a mistake gets fixed: a wrong tap is noticed within seconds, and
 * this is the one place it can be undone without leaving the camera.
 *
 * Only this staffer's own actions. At a door with three scanners the
 * event-wide feed is mostly other people's work, and the row you need to undo
 * is always one of yours. Everybody's is the Log tab.
 */
export function RecentScans({
  eventId,
  deviceLabel,
  admitting,
  denying,
  onAdmit,
  onDeny,
}: {
  eventId: string;
  deviceLabel: string;
  admitting: boolean;
  denying: boolean;
  onAdmit: (ticketNumber: string) => void;
  onDeny: (ticketId: string, reason: DenyReasonValue, note: string) => void;
}) {
  const [openTicketId, setOpenTicketId] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<UndoRequest | null>(null);

  const utils = api.useUtils();

  const scans = api.door.recentScans.useQuery(
    { eventId, limit: 3, mine: true },
    { enabled: !!eventId, refetchInterval: 10_000 },
  );

  // An undo moves the headcount and changes what the list itself may offer
  // next, so everything that reads a ticket's standing is refreshed.
  const refresh = () => {
    void utils.door.recentScans.invalidate();
    void utils.door.summary.invalidate();
    void utils.door.doorList.invalidate();
    void utils.door.ticketDetail.invalidate();
    void utils.door.orderTickets.invalidate();
    void utils.door.activity.invalidate();
  };

  const undoAdmission = api.door.revertAdmission.useMutation({
    onSuccess: () => {
      playFeedback("warn");
      toast.success("Admission undone.");
      setConfirm(null);
      refresh();
    },
    onError: (error) => toast.error(error.message),
  });

  const undoDenial = api.door.revertDenial.useMutation({
    onSuccess: () => {
      playFeedback("warn");
      toast.success("Refusal taken back.");
      setConfirm(null);
      refresh();
    },
    onError: (error) => toast.error(error.message),
  });

  const busy = undoAdmission.isPending || undoDenial.isPending;
  const rows = scans.data ?? [];

  return (
    <div>
      {rows.length === 0 ? (
        <p className="px-3 py-3 text-[13px] text-white/45">
          {scans.isPending ? "\u00a0" : "Your scans show here."}
        </p>
      ) : (
        <ul>
          {rows.map((scan) => (
            <ScanRow
              key={scan.id}
              scan={scan}
              busy={busy}
              onOpen={setOpenTicketId}
              onUndo={setConfirm}
            />
          ))}
        </ul>
      )}

      {confirm && (
        <UndoConfirm
          request={confirm}
          pending={busy}
          onCancel={() => setConfirm(null)}
          onConfirm={() => {
            if (confirm.kind === "admission") {
              undoAdmission.mutate({ eventId, ticketId: confirm.ticketId });
              return;
            }
            undoDenial.mutate({
              eventId,
              ticketId: confirm.ticketId,
              deviceLabel: deviceLabel || undefined,
            });
          }}
        />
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

type UndoRequest = {
  kind: "admission" | "denial";
  ticketId: string;
  who: string;
};

function ScanRow({
  scan,
  busy,
  onOpen,
  onUndo,
}: {
  scan: Scan;
  busy: boolean;
  onOpen: (ticketId: string) => void;
  onUndo: (request: UndoRequest) => void;
}) {
  // Pulled out of the row so the narrowing survives into the handlers below.
  const { ticketId, undo } = scan;
  const tone = scanResultTone(scan.result);
  const who =
    scan.ticket?.attendeeName ?? scan.ticket?.ticketNumber ?? "Unknown code";

  // An admission is the dot alone; anything else says what it was.
  const detail =
    tone === "in"
      ? scan.ticket?.tier?.name
      : [
          scanResultShort(scan.result),
          scan.denyReason ? denyReasonLabel(scan.denyReason) : null,
        ]
          .filter(Boolean)
          .join(" · ");

  return (
    <li className="flex h-11 items-center px-3">
      <button
        type="button"
        disabled={!ticketId}
        onClick={() => ticketId && onOpen(ticketId)}
        className="flex min-w-0 flex-1 items-center gap-3 self-stretch text-left"
      >
        <span
          className={`size-2 shrink-0 rounded-full ${TONE_DOT[tone]}`}
          aria-hidden
        />
        <span className="min-w-0 flex-1 truncate text-[14px]">
          {who}
          {detail ? <span className="text-white/45"> · {detail}</span> : null}
        </span>
        <span className="shrink-0 text-[12px] text-white/45 tabular-nums">
          {formatClock(new Date(scan.createdAt))}
        </span>
      </button>

      {/* Offered only while it still stands: the server decides against the
          ticket's current state, so a row already undone or overtaken by a
          later scan stops showing it. */}
      {undo && ticketId && (
        <button
          type="button"
          disabled={busy}
          onClick={() => onUndo({ kind: undo, ticketId, who })}
          className="t-label ml-2 shrink-0 rounded-full border border-white/40 px-3 py-[7px] text-[10px] disabled:opacity-50"
        >
          Undo
        </button>
      )}
    </li>
  );
}

/** `21:04`, in the phone's own time: these rows are minutes old. */
function formatClock(date: Date): string {
  return date.toLocaleTimeString("en-NZ", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
}

/**
 * Ask before taking something back.
 *
 * Its own screen rather than a second tap on the same button: this sits inches
 * from rows staff are skimming, and a stray double-tap would sail straight
 * through an inline "Sure?".
 *
 * The two cases are not equally serious and the wording says so. Undoing an
 * admission moves the headcount and puts somebody back outside; taking back a
 * refusal only restores a choice, and the original stays in the history either
 * way.
 */
function UndoConfirm({
  request,
  pending,
  onCancel,
  onConfirm,
}: {
  request: UndoRequest;
  pending: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  const admission = request.kind === "admission";

  return (
    <div className="bg-warning-solid fixed inset-0 z-50 flex flex-col pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)] text-white">
      <div className="flex flex-1 flex-col items-center justify-center px-6 text-center">
        <p className="t-heading text-[34px]">
          {admission ? "Undo admission?" : "Take back refusal?"}
        </p>
        <p className="mt-4 max-w-sm text-[17px] text-white/90">
          {admission
            ? `${request.who} goes back to not arrived, and the headcount drops by one.`
            : `${request.who} can be admitted again. The refusal stays in their history either way.`}
        </p>
        {admission && (
          <p className="mt-6 max-w-sm text-[15px] text-white/80">
            Use this for a mis-scan, not to turn somebody away. Refusing entry
            keeps a reason on the ticket.
          </p>
        )}
      </div>

      <div className="space-y-3 p-5 pb-8">
        <ExceptionAction onClick={onConfirm} disabled={pending}>
          {pending
            ? "Undoing…"
            : admission
              ? "Yes, undo it"
              : "Yes, take it back"}
        </ExceptionAction>
        <SafeAction onClick={onCancel} disabled={pending}>
          Cancel
        </SafeAction>
      </div>
    </div>
  );
}
