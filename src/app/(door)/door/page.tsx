"use client";

import Link from "next/link";

import { api } from "~/trpc/react";
import { Button } from "~/components/site/ui";
import { playFeedback, unlockAudio } from "~/components/door/feedback";
import {
  Caption,
  Eyebrow,
  Loading,
  Notice,
  Pill,
  cardClass,
} from "~/components/door/ui";
import { useDeviceLabel } from "~/components/door/device-label";
import { formatEventDate, formatEventTime } from "~/lib/ticketing/dates";
import { cn } from "~/lib/utils";

/**
 * Pick a door.
 *
 * `door.myEvents` already returns exactly the events this person may scan:
 * every event for an admin or organiser, otherwise the ones they are rostered
 * on.
 *
 * Which door this phone is gets named here too, on the way in, rather than on
 * the scanner, whose screen belongs to the camera. Same as the app.
 */
export default function DoorEventPicker() {
  const events = api.door.myEvents.useQuery(undefined, { retry: false });
  const [deviceLabel, setDeviceLabel] = useDeviceLabel();

  return (
    <div className="flex min-h-dvh flex-col" onPointerDown={unlockAudio}>
      <main className="mx-auto w-full max-w-lg flex-1 space-y-4 px-4 pt-[calc(env(safe-area-inset-top)+1rem)] pb-6">
        <div className="space-y-1">
          <Eyebrow>Door mode</Eyebrow>
          <h1 className="t-heading text-[30px]">Tonight</h1>
        </div>

        {events.isPending ? (
          <Loading />
        ) : events.isError ? (
          <Notice
            title="You're not on the door"
            detail="Ask an organiser to add you to this event's door staff."
          />
        ) : events.data.length === 0 ? (
          <Notice
            title="No events to scan"
            detail="An admin can add you to an event's door staff."
          />
        ) : (
          events.data.map((event) => (
            <Link
              key={event.id}
              href={`/door/${event.id}`}
              className={cn(
                cardClass,
                "flex items-center gap-3 p-4 transition-opacity active:opacity-80",
              )}
            >
              <div className="min-w-0 flex-1 space-y-1">
                <Caption>
                  {formatEventDate(event.startsAt, event.timezone)} ·{" "}
                  {formatEventTime(
                    event.doorsAt ?? event.startsAt,
                    event.timezone,
                  )}{" "}
                  doors
                </Caption>
                <p className="truncate text-[15px] font-bold">{event.name}</p>
                {event.venueName ? (
                  <Caption className="truncate">{event.venueName}</Caption>
                ) : null}
              </div>
              {event.isR18 ? <Pill tone="warn">R18</Pill> : null}
            </Link>
          ))
        )}

        {events.data?.length ? (
          <>
            <div className="space-y-2 pt-4">
              <Eyebrow>This phone</Eyebrow>
              <input
                value={deviceLabel}
                onChange={(e) => setDeviceLabel(e.target.value)}
                placeholder="Front door"
                maxLength={60}
                autoComplete="off"
                className="h-11.5 w-full rounded-full border border-white/20 bg-transparent px-4 text-[16px] text-white outline-none placeholder:text-white/45 focus:border-white/50"
              />
              <Caption>
                Shows on every scan you take, so the log can tell doors apart.
              </Caption>
            </div>

            {/* The failure this prevents is a phone that came out of a pocket
                on silent, whose holder then spends an hour not noticing the
                scans that came back red. */}
            <div className="space-y-2 pt-4">
              <Eyebrow>Sound check</Eyebrow>
              <div className="grid grid-cols-3 gap-2">
                <FeedbackTest tone="success">In</FeedbackTest>
                <FeedbackTest tone="warn">Already in</FeedbackTest>
                <FeedbackTest tone="error">No</FeedbackTest>
              </div>
              <Caption>
                Play each before there&apos;s a queue. Hear nothing and the
                phone is on silent.
              </Caption>
            </div>
          </>
        ) : null}
      </main>

      {/* Pinned to the bottom and full width: leaving the door is a deliberate
          act done one-handed, often in the dark, so it gets a real target
          rather than a link you have to scroll to find. */}
      <div className="sticky bottom-0 border-t-2 border-white/10 bg-black px-4 pt-4 pb-[calc(env(safe-area-inset-bottom)+1rem)]">
        <div className="mx-auto max-w-lg">
          <Link
            href="/"
            className="t-label flex h-11.5 w-full items-center justify-center rounded-full border border-white/40 text-[12px]"
          >
            Leave door mode
          </Link>
        </div>
      </div>
    </div>
  );
}

function FeedbackTest({
  tone,
  children,
}: {
  tone: "success" | "warn" | "error";
  children: React.ReactNode;
}) {
  return (
    <Button
      variant="outline"
      size="sm"
      className="w-full px-2"
      onClick={() => {
        unlockAudio();
        playFeedback(tone);
      }}
    >
      {children}
    </Button>
  );
}
