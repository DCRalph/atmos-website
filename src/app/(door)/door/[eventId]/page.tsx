"use client";

import { useCallback, useState } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import { Flashlight, FlashlightOff, Plus, Search } from "lucide-react";
import { toast } from "sonner";

import { api, type RouterOutputs } from "~/trpc/react";
import { Button, IconButton } from "~/components/site/ui";
import { ActivityFeed } from "~/components/door/activity-feed";
import { CameraScanner } from "~/components/door/camera-scanner";
import { CheckPanel } from "~/components/door/check-panel";
import { useDeviceLabel } from "~/components/door/device-label";
import { DoorHeader, type DoorMode } from "~/components/door/door-header";
import { useDoorSummary } from "~/components/door/door-state";
import { FindSheet } from "~/components/door/find-sheet";
import { GuestsPanel } from "~/components/door/guests-panel";
import { HeadcountDock } from "~/components/door/headcount-dock";
import { playFeedback, unlockAudio } from "~/components/door/feedback";
import { IdPanel } from "~/components/door/id-panel";
import { RecentScans } from "~/components/door/recent-scans";
import { ScanResultScreen } from "~/components/door/scan-result-screen";
import { SellPanel } from "~/components/door/sell-panel";
import { Loading, Notice } from "~/components/door/ui";
import type { DenyReasonValue } from "~/lib/ticketing/deny-reasons";

type ScanOutcome = RouterOutputs["door"]["scan"];

/** Either half of the door: a scanned code, or a ticket number off the list. */
type Lookup =
  | { kind: "token"; token: string }
  | { kind: "ticketNumber"; ticketNumber: string };

/**
 * One event's door: Scan, Guests, Sell, Check, ID and Log.
 *
 * Laid out the way the iOS app lays it out, so staff can move between the two
 * without relearning anything: a glass header floats over every tab with the
 * headcount and a row of pill tabs, and the scanner is the door's home. Over
 * its camera sit everything a busy line needs: the last few scans, the room's
 * count with its someone-left button, Find (anybody, by name or typed ticket
 * number) and Sell. Every answer is a full-screen colour.
 *
 * Admissions run through this page whichever tab started them, so the scan,
 * the typed number, Find and the person sheet all end on the same result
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
  /** Find, open over the camera, with whatever name it was opened with. */
  const [finding, setFinding] = useState<{ query: string } | null>(null);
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

  const summary = useDoorSummary(eventId);

  const afterDecision = () => {
    void utils.door.summary.invalidate({ eventId });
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
    if (next !== "scan") {
      setTorch(false);
      setFinding(null);
    }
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
      // Admitting anybody from Find closes it, so the answer shows on the
      // scanner behind it.
      setFinding(null);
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
  const busyAdmitting = scan.isPending || manual.isPending;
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
            paused={outcome !== null || finding !== null || busyAdmitting}
            torch={torch}
            onTorchAvailable={setHasTorch}
            className="absolute inset-0"
          />

          <div
            aria-hidden
            className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center pb-40"
          >
            {/* Square: it frames the image, and imagery never takes a radius. */}
            <div className="relative size-55">
              <span className="border-site-accent absolute top-0 left-0 size-9 border-t-3 border-l-3" />
              <span className="border-site-accent absolute top-0 right-0 size-9 border-t-3 border-r-3" />
              <span className="border-site-accent absolute bottom-0 left-0 size-9 border-b-3 border-l-3" />
              <span className="border-site-accent absolute right-0 bottom-0 size-9 border-r-3 border-b-3" />
            </div>
            <p className="t-label mt-4 px-6 text-center text-[11px]">
              {busyAdmitting ? "Checking…" : "Point at the ticket QR"}
            </p>
          </div>

          {/* The torch, under the header on the right, where the thumb holding
              the phone reaches it. */}
          {hasTorch && (
            <div
              className="absolute inset-x-0 px-4"
              style={{ top: headerBottom + 12 }}
            >
              <div className="mx-auto flex max-w-lg justify-end">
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
              </div>
            </div>
          )}

          <div className="absolute inset-x-0 bottom-0 px-4 pb-[calc(env(safe-area-inset-bottom)+0.5rem)]">
            <div className="mx-auto max-w-lg space-y-2">
              <div className="glass-dark rounded-2xl p-1.5">
                <RecentScans
                  eventId={eventId}
                  deviceLabel={deviceLabel}
                  {...busy}
                  onAdmit={(ticketNumber) => admitByNumber(ticketNumber)}
                  onDeny={denyTicket}
                />
              </div>
              <HeadcountDock eventId={eventId} deviceLabel={deviceLabel} />
              <div className="flex gap-2">
                <Button
                  variant="glass"
                  className="h-11.5 flex-1"
                  onClick={() => setFinding({ query: "" })}
                >
                  <Search className="size-4" aria-hidden />
                  Find
                </Button>
                <Button
                  className="h-11.5 flex-1"
                  onClick={() => changeMode("sell")}
                >
                  <Plus className="size-4" aria-hidden />
                  Sell
                </Button>
              </div>
            </div>
          </div>

          {finding && (
            <FindSheet
              eventId={eventId}
              initialQuery={finding.query}
              {...busy}
              onAdmit={(ticketNumber) => admitByNumber(ticketNumber)}
              onDeny={denyTicket}
              onClose={() => setFinding(null)}
            />
          )}
        </div>
      ) : (
        <main
          className="mx-auto w-full max-w-lg px-4 pb-[calc(env(safe-area-inset-bottom)+2rem)]"
          style={{ paddingTop: headerBottom + 12 }}
        >
          {mode === "guests" && <GuestsPanel eventId={eventId} />}

          {mode === "sell" && (
            <SellPanel
              eventId={eventId}
              deviceLabel={deviceLabel}
              isManager={isManager}
              onSold={afterDecision}
              onDone={() => changeMode("scan")}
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
            changeMode("scan");
            setFinding({ query });
          }}
          onDeny={(reason, note) => {
            if (outcome.ticket) denyTicket(outcome.ticket.id, reason, note);
          }}
        />
      )}
    </div>
  );
}
