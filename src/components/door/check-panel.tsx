"use client";

import { useEffect, useState } from "react";
import { Loader2 } from "lucide-react";

import { api } from "~/trpc/react";
import { CameraScanner } from "~/components/door/camera-scanner";
import { CheckResultScreen } from "~/components/door/check-result";
import { TicketNumberEntry } from "~/components/door/ticket-number-entry";
import { SafeAction } from "~/components/door/controls";
import { playFeedback } from "~/components/door/feedback";
import { cardClass } from "~/components/door/ui";
import { cn } from "~/lib/utils";

type Lookup =
  | { kind: "token"; token: string }
  | { kind: "ticketNumber"; ticketNumber: string };

/**
 * Checking a ticket without using it.
 *
 * The door's other tabs all end in a decision. This one deliberately doesn't:
 * it is for the moment when somebody is arguing that they were never let in,
 * or a manager wants to know what happened to a ticket before anybody acts.
 * Scanning to find out is not an option: the scan itself would admit them, or
 * burn the ticket as a duplicate, on the way to the answer.
 *
 * Camera and typed number both land in the same place, because the two reasons
 * to open this tab are a code somebody is holding up and a number read off a
 * printout. The viewfinder is shorter than tall: a check is a considered
 * action with reading below it, not a queue at speed.
 */
export function CheckPanel({
  eventId,
  timezone,
}: {
  eventId: string;
  timezone: string;
}) {
  const [lookup, setLookup] = useState<Lookup | null>(null);

  const check = api.door.checkTicket.useQuery(
    { eventId, lookup: lookup! },
    { enabled: lookup !== null, retry: false },
  );

  const verdict = check.data?.verdict;
  useEffect(() => {
    if (!verdict) return;
    playFeedback(
      verdict === "OK"
        ? "success"
        : verdict === "ALREADY_IN"
          ? "warn"
          : "error",
    );
  }, [verdict]);

  const waiting = lookup !== null && !check.data && !check.isError;

  return (
    <>
      <div className="space-y-4">
        {/* Edge to edge, like the scanner, and square-cornered: it frames
            the image, and imagery never takes a radius. */}
        <div className="relative -mx-4">
          <CameraScanner
            onScan={(token) => setLookup({ kind: "token", token })}
            paused={lookup !== null}
            className="aspect-[1.25]"
          />
          <div
            aria-hidden
            className="pointer-events-none absolute inset-6 rounded-2xl border-2 border-white/25"
          />
        </div>

        <p className="text-center text-[15px] text-white/65">
          {waiting ? (
            <span className="inline-flex items-center gap-2">
              <Loader2 className="size-4 animate-spin" aria-hidden />
              Looking it up…
            </span>
          ) : (
            "Point at the ticket QR"
          )}
        </p>

        <p
          className={cn(
            cardClass,
            "rounded-none p-3 text-[13px] text-white/45",
          )}
        >
          Looks a ticket up and shows everything that has happened to it. Nobody
          is admitted and nothing is recorded.
        </p>

        <TicketNumberEntry
          label="Or type the ticket number"
          pending={waiting}
          submitLabel="Look it up"
          pendingLabel="Looking…"
          onSubmit={(ticketNumber) =>
            setLookup({ kind: "ticketNumber", ticketNumber })
          }
        />
      </div>

      {/* A lookup that fails outright: offline, or a shift that ended
          mid-queue. Its own screen rather than a toast, so the camera stays
          paused until it has been read and dismissed. */}
      {check.isError && lookup !== null && (
        <div className="fixed inset-0 z-50 flex flex-col bg-black pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)] text-white">
          <div className="flex flex-1 flex-col items-center justify-center px-6 text-center">
            <p className="t-heading text-danger text-[30px]">
              Couldn&apos;t check that
            </p>
            <p className="mt-3 max-w-sm text-[15px] text-white/65">
              {check.error.message}
            </p>
          </div>
          <div className="p-4 pb-6">
            <SafeAction onClick={() => setLookup(null)}>Back</SafeAction>
          </div>
        </div>
      )}

      {check.data && (
        <CheckResultScreen
          check={check.data}
          timezone={timezone}
          onDismiss={() => setLookup(null)}
        />
      )}
    </>
  );
}
