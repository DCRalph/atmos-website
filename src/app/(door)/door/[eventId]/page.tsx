"use client";

import { useCallback, useState } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import { Flashlight, FlashlightOff, Keyboard, Search } from "lucide-react";
import { toast } from "sonner";

import { api, type RouterOutputs } from "~/trpc/react";
import { Button, IconButton } from "~/components/site/ui";
import { ActivityFeed } from "~/components/door/activity-feed";
import { CameraScanner } from "~/components/door/camera-scanner";
import { CheckPanel } from "~/components/door/check-panel";
import { useDeviceLabel } from "~/components/door/device-label";
import { DoorHeader, type DoorMode } from "~/components/door/door-header";
import { DoorList } from "~/components/door/door-list";
import { playFeedback, unlockAudio } from "~/components/door/feedback";
import { IdPanel } from "~/components/door/id-panel";
import { RecentScans } from "~/components/door/recent-scans";
import { ScanResultScreen } from "~/components/door/scan-result-screen";
import { SellPanel } from "~/components/door/sell-panel";
import { TicketNumberEntry } from "~/components/door/ticket-number-entry";
import { Loading, Notice } from "~/components/door/ui";
import type { DenyReasonValue } from "~/lib/ticketing/deny-reasons";

type ScanOutcome = RouterOutputs["door"]["scan"];

/** Either half of the door: a scanned code, or a ticket number off the list. */
type Lookup =
  | { kind: "token"; token: string }
  | { kind: "ticketNumber"; ticketNumber: string };

/**
 * One event's door: Scan, Manual, List, Sell, Check, ID and Log.
 *
 * Laid out the way the iOS app lays it out, so staff can move between the two
 * without relearning anything: a glass header floats over every tab with the
 * headcount and a row of pill tabs, the scanner is the whole screen with the
 * last few scans and the ways round a code that won't read floating over it,
 * and every answer is a full-screen colour.
 *
 * Admissions run through this page whichever tab started them, so the scan,
 * the typed number, the list and the person sheet all end on the same result
 * screen with the same deny and override controls.
 */
export default function DoorScannerPage() {
  const params = useParams<{ eventId: string }>();
  const eventId = params.eventId;

  const [deviceLabel] = useDeviceLabel();
  const [outcome, setOutcome] = useState<ScanOutcome | null>(null);
  const [lastLookup, setLastLookup] = useState<Lookup | null>(null);
  const [mode, setMode] = useState<DoorMode>("scan");
  const [headerBottom, setHeaderBottom] = useState(0);
  const [torch, setTorch] = useState(false);
  const [hasTorch, setHasTorch] = useState(false);
  /** A name handed to the list by "Find them on the list". */
  const [listSearch, setListSearch] = useState({ query: "", key: 0 });
  /**
   * The ticket an ID check is being run against, when the ID tab was opened
   * from a scan result rather than on its own. It is what turns on the name
   * comparison and the "already used tonight" check, so it is carried across
   * the tab switch rather than being asked for again.
   */
  const [idTicket, setIdTicket] = useState<{
    id: string;
    name: string | null;
  } | null>(null);

  const utils = api.useUtils();

  // Polled: on a second door the headcount moves without anything happening
  // on this phone, and a stale number is one staff act on.
  const summary = api.door.summary.useQuery(
    { eventId },
    { enabled: !!eventId, refetchInterval: 15_000 },
  );

  const afterDecision = () => {
    void summary.refetch();
    void utils.door.doorList.invalidate();
    void utils.door.orderTickets.invalidate();
    void utils.door.recentScans.invalidate();
    void utils.door.activity.invalidate();
  };

  const scan = api.door.scan.useMutation({
    onSuccess: (result) => {
      setOutcome(result);
      playFeedback(
        result.admit
          ? "success"
          : result.result === "DUPLICATE"
            ? "warn"
            : "error",
      );
      afterDecision();
    },
    onError: (error) => {
      playFeedback("error");
      toast.error(error.message);
    },
  });

  const manual = api.door.admitByTicketNumber.useMutation({
    onSuccess: (result) => {
      setOutcome(result);
      playFeedback(
        result.admit
          ? "success"
          : result.result === "DUPLICATE"
            ? "warn"
            : "error",
      );
      afterDecision();
    },
    onError: (error) => {
      playFeedback("error");
      toast.error(error.message);
    },
  });

  const deny = api.door.deny.useMutation({
    onSuccess: (result) => {
      setOutcome(result);
      playFeedback("error");
      // A denial can revert an admission, so the headcount moves too.
      afterDecision();
    },
    onError: (error) => {
      playFeedback("error");
      toast.error(error.message);
    },
  });

  /**
   * Switching tabs, which also drops any ticket an ID check was carrying. A
   * ticket picked up from a scan result belongs to that visit only: leaving it
   * attached would silently compare the next stranger's licence against a name
   * from ten minutes ago.
   */
  const changeMode = useCallback((next: DoorMode) => {
    if (next !== "id") setIdTicket(null);
    if (next !== "scan") setTorch(false);
    setMode(next);
  }, []);

  const handleScan = useCallback(
    (token: string) => {
      setLastLookup({ kind: "token", token });
      scan.mutate({ eventId, token, deviceLabel: deviceLabel || undefined });
    },
    [eventId, deviceLabel, scan],
  );

  const admitByNumber = useCallback(
    (ticketNumber: string, override = false) => {
      setLastLookup({ kind: "ticketNumber", ticketNumber });
      manual.mutate({
        eventId,
        ticketNumber,
        deviceLabel: deviceLabel || undefined,
        override,
      });
    },
    [eventId, deviceLabel, manual],
  );

  const denyTicket = useCallback(
    (ticketId: string, reason: DenyReasonValue, note: string) =>
      deny.mutate({
        eventId,
        ticketId,
        reason,
        note: note.trim() || undefined,
        deviceLabel: deviceLabel || undefined,
      }),
    [eventId, deviceLabel, deny],
  );

  // Re-runs whichever lookup produced the result on screen, with the override
  // flag set. Both endpoints funnel into the same scan path server-side.
  const handleOverride = useCallback(() => {
    if (!lastLookup) return;
    if (lastLookup.kind === "token") {
      scan.mutate({
        eventId,
        token: lastLookup.token,
        deviceLabel: deviceLabel || undefined,
        override: true,
      });
      return;
    }
    admitByNumber(lastLookup.ticketNumber, true);
  }, [lastLookup, eventId, deviceLabel, scan, admitByNumber]);

  if (summary.isPending) {
    return <Loading label="Opening the door" />;
  }

  if (!summary.data) {
    return (
      <main className="mx-auto max-w-lg px-4 pt-16">
        <Notice
          title="You're not on the door"
          detail="Ask an organiser to add you to this event's door staff."
          action={
            <Link
              href="/door"
              className="t-label inline-flex h-11 items-center rounded-full border border-white/40 px-6 text-[12px]"
            >
              Back
            </Link>
          }
        />
      </main>
    );
  }

  const { event, isManager } = summary.data;
  const busy = { admitting: manual.isPending, denying: deny.isPending };

  return (
    // The first tap anywhere unlocks audio for the rest of the session.
    <div onPointerDown={unlockAudio}>
      <DoorHeader
        summary={summary.data}
        deviceLabel={deviceLabel}
        mode={mode}
        onMode={changeMode}
        onHeight={setHeaderBottom}
      />

      {mode === "scan" ? (
        // The camera is the whole screen; everything else floats over it,
        // the header included.
        <div className="fixed inset-0 bg-black">
          <CameraScanner
            onScan={handleScan}
            // Also paused while a scan is in flight: the result isn't on screen
            // yet, and a second code in frame would queue a scan nobody asked
            // for.
            paused={outcome !== null || scan.isPending}
            torch={torch}
            onTorchAvailable={setHasTorch}
            className="absolute inset-0"
          />

          <div
            aria-hidden
            className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center pb-30"
          >
            {/* Square: it frames the image, and imagery never takes a radius. */}
            <div className="relative size-60">
              <span className="border-site-accent absolute top-0 left-0 size-9 border-t-3 border-l-3" />
              <span className="border-site-accent absolute top-0 right-0 size-9 border-t-3 border-r-3" />
              <span className="border-site-accent absolute bottom-0 left-0 size-9 border-b-3 border-l-3" />
              <span className="border-site-accent absolute right-0 bottom-0 size-9 border-r-3 border-b-3" />
            </div>
            <p className="t-label mt-4 text-[11px]">
              {scan.isPending ? "Checking…" : "Point at the ticket QR"}
            </p>
          </div>

          <div className="absolute inset-x-0 bottom-0 px-4 pb-[calc(env(safe-area-inset-bottom)+0.5rem)]">
            <div className="mx-auto max-w-lg space-y-3">
              {/* The site's panel shape: rounded, with one hard corner. */}
              <div className="glass-dark rounded-t-2xl rounded-br-2xl p-1.5">
                <RecentScans
                  eventId={eventId}
                  deviceLabel={deviceLabel}
                  {...busy}
                  onAdmit={(ticketNumber) => admitByNumber(ticketNumber)}
                  onDeny={denyTicket}
                />
              </div>
              <div className="flex gap-2">
                <Button
                  variant="glass"
                  className="h-11.5 flex-1"
                  onClick={() => changeMode("manual")}
                >
                  <Keyboard className="size-4" aria-hidden />
                  Type number
                </Button>
                <IconButton
                  label="Find on the list"
                  className="size-11.5"
                  onClick={() => changeMode("list")}
                >
                  <Search className="size-5" aria-hidden />
                </IconButton>
                {hasTorch && (
                  <IconButton
                    label={torch ? "Torch off" : "Torch on"}
                    className="size-11.5"
                    onClick={() => setTorch(!torch)}
                  >
                    {torch ? (
                      <FlashlightOff className="size-5" aria-hidden />
                    ) : (
                      <Flashlight className="size-5" aria-hidden />
                    )}
                  </IconButton>
                )}
              </div>
            </div>
          </div>
        </div>
      ) : (
        <main
          className="mx-auto w-full max-w-lg px-4 pb-[calc(env(safe-area-inset-bottom)+2rem)]"
          style={{ paddingTop: headerBottom + 12 }}
        >
          {mode === "manual" && (
            // For a cracked screen or a dead phone. Resolves the typed number
            // to the ticket and runs the identical scan path, so nothing slips
            // past the duplicate check because it was typed.
            <TicketNumberEntry
              pending={manual.isPending}
              submitLabel="Look it up"
              pendingLabel="Checking…"
              autoFocus
              onSubmit={(ticketNumber) => admitByNumber(ticketNumber)}
            />
          )}

          {mode === "list" && (
            <DoorList
              key={listSearch.key}
              eventId={eventId}
              initialSearch={listSearch.query}
              {...busy}
              onAdmit={(ticketNumber) => admitByNumber(ticketNumber)}
              onDeny={denyTicket}
            />
          )}

          {mode === "sell" && (
            <SellPanel
              eventId={eventId}
              deviceLabel={deviceLabel}
              isManager={isManager}
              onSold={afterDecision}
            />
          )}

          {mode === "check" && (
            <CheckPanel eventId={eventId} timezone={event.timezone} />
          )}

          {mode === "id" && (
            <IdPanel
              eventId={eventId}
              isManager={isManager}
              ticketId={idTicket?.id}
              attendeeName={idTicket?.name}
              // Straight back to the queue when that is where this came from;
              // an ID check off a scan is one step in a longer job.
              onDone={idTicket ? () => changeMode("scan") : undefined}
            />
          )}

          {mode === "log" && (
            <ActivityFeed
              eventId={eventId}
              {...busy}
              onAdmit={(ticketNumber) => admitByNumber(ticketNumber)}
              onDeny={denyTicket}
            />
          )}
        </main>
      )}

      {outcome && (
        <ScanResultScreen
          eventId={eventId}
          outcome={outcome}
          canOverride={isManager}
          overriding={scan.isPending || manual.isPending}
          denying={deny.isPending}
          onDismiss={() => setOutcome(null)}
          onOverride={handleOverride}
          onCheckId={(ticketId, attendeeName) => {
            setOutcome(null);
            setTorch(false);
            setMode("id");
            setIdTicket({ id: ticketId, name: attendeeName });
          }}
          onFindOnList={(query) => {
            setOutcome(null);
            setListSearch((current) => ({ query, key: current.key + 1 }));
            changeMode("list");
          }}
          onDeny={(reason, note) => {
            if (outcome.ticket) denyTicket(outcome.ticket.id, reason, note);
          }}
        />
      )}
    </div>
  );
}
