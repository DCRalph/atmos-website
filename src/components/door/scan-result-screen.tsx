"use client";

import { useEffect, useState } from "react";
import { History } from "lucide-react";

import {
  AccessBadge,
  DenialCard,
  DenyReasonPicker,
  ExceptionAction,
  SafeAction,
  SideAction,
  resultPanelClass,
} from "~/components/door/controls";
import { TicketHistorySheet } from "~/components/door/ticket-timeline";
import { formatTimeAgo } from "~/lib/ticketing/dates";
import type { DenyReasonValue } from "~/lib/ticketing/deny-reasons";
import type { RouterOutputs } from "~/trpc/react";

type ScanOutcome = RouterOutputs["door"]["scan"];

/**
 * The full-screen result.
 *
 * Colour carries the meaning at arm's length; the words are for when someone
 * looks closer. The duplicate state deliberately leads with *how long ago* the
 * ticket came through, because that is the fact door staff actually use to
 * decide whether they're looking at a mistake or a shared screenshot.
 *
 * Every screen here obeys one rule: **the bottom button is always the harmless
 * one.** Next, Cancel, Back: whatever gets you out without changing anything
 * lives full-width at the bottom, in white, in the same place every time. It is
 * the button that gets tapped a few hundred times a night without being read,
 * so it must never be the button that lets a stranger in.
 *
 * Anything that changes a decision (admitting a duplicate, refusing entry)
 * sits above that, tinted or bordered rather than filled, and takes a second
 * tap on a screen that says what is about to happen. At arm's length in the
 * dark, "hard to do by accident" matters more than "quick".
 *
 * Drawn as the app draws it: the verdict huge in the heading face, the name in
 * display type, panels with the site's notch.
 */

const TONE = {
  admitted: { bg: "bg-success-solid", label: "IN" },
  reentry: { bg: "bg-info-solid", label: "RE-ENTRY" },
  duplicate: { bg: "bg-warning-solid", label: "ALREADY ADMITTED" },
  denied: { bg: "bg-danger-solid", label: "REFUSED" },
  previouslyDenied: { bg: "bg-danger-solid", label: "REFUSED EARLIER" },
  rejected: { bg: "bg-danger-solid", label: "NO ENTRY" },
} as const;

function toneFor(result: ScanOutcome["result"]): keyof typeof TONE {
  switch (result) {
    case "ADMITTED":
    case "OVERRIDE_ADMITTED":
      return "admitted";
    case "REENTRY":
      return "reentry";
    case "DUPLICATE":
      return "duplicate";
    case "DENIED":
      return "denied";
    case "PREVIOUSLY_DENIED":
      return "previouslyDenied";
    default:
      return "rejected";
  }
}

/** Results where the door still has a person in front of them to judge. */
function canDeny(outcome: ScanOutcome): boolean {
  if (!outcome.ticket) return false;
  return (
    outcome.result === "ADMITTED" ||
    outcome.result === "OVERRIDE_ADMITTED" ||
    outcome.result === "REENTRY" ||
    outcome.result === "DUPLICATE"
  );
}

type Step = "result" | "deny" | "confirm-admit" | "history";

export function ScanResultScreen({
  eventId,
  outcome,
  onDismiss,
  onOverride,
  onDeny,
  onCheckId,
  onFindOnList,
  canOverride,
  overriding,
  denying,
}: {
  eventId: string;
  outcome: ScanOutcome;
  onDismiss: () => void;
  onOverride: () => void;
  onDeny: (reason: DenyReasonValue, note: string) => void;
  /** Hands the ticket to the ID tab. Absent where there is no ID panel. */
  onCheckId?: (ticketId: string, attendeeName: string | null) => void;
  /**
   * The way out when the code is the problem rather than the person: a
   * smashed screen, a forwarded email, the wrong QR. Takes whatever name the
   * scan knows straight into the list search.
   */
  onFindOnList?: (search: string) => void;
  /** Door managers only. */
  canOverride: boolean;
  overriding: boolean;
  denying: boolean;
}) {
  const [step, setStep] = useState<Step>("result");

  // A new scan result — including the one that comes back from denying or
  // overriding — always lands on the result screen, never on the sub-screen
  // that produced it.
  useEffect(() => {
    setStep("result");
  }, [outcome]);

  const tone = TONE[toneFor(outcome.result)];
  const showDeny = canDeny(outcome);
  const showOverride = outcome.canOverride && canOverride;

  if (step === "deny" && outcome.ticket) {
    return (
      <DenyReasonPicker
        attendee={
          outcome.ticket.invitedByName
            ? `${outcome.ticket.attendeeName ?? outcome.ticket.buyerName ?? "This guest"} · invited by ${outcome.ticket.invitedByName}`
            : (outcome.ticket.attendeeName ?? outcome.ticket.buyerName)
        }
        pending={denying}
        onCancel={() => setStep("result")}
        onConfirm={onDeny}
      />
    );
  }

  if (step === "confirm-admit") {
    return (
      <ConfirmAdmit
        outcome={outcome}
        pending={overriding}
        onCancel={() => setStep("result")}
        onConfirm={onOverride}
      />
    );
  }

  if (step === "history" && outcome.ticket) {
    return (
      <TicketHistorySheet
        eventId={eventId}
        ticketId={outcome.ticket.id}
        onBack={() => setStep("result")}
      />
    );
  }

  const findQuery =
    outcome.ticket?.attendeeName ??
    outcome.ticket?.buyerName ??
    outcome.ticket?.ticketNumber ??
    "";

  return (
    <div
      className={`fixed inset-0 z-50 flex flex-col pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)] ${tone.bg} text-white`}
      role="alert"
      aria-live="assertive"
    >
      {/* Scrolls rather than stretching: with a name, a badge, a duplicate
          warning, a photo-ID line and an R18 flag all showing at once, a fixed
          body runs straight under the buttons. */}
      <div className="flex min-h-0 flex-1 flex-col items-center gap-2 overflow-y-auto px-6 py-6 text-center [&>*:first-child]:mt-auto [&>*:last-child]:mb-auto">
        <p className="t-heading text-[clamp(2rem,13vw,3.25rem)] leading-[1.05]">
          {tone.label}
        </p>

        {/* Said before anything else about the ticket: a lifetime pass is the
            one kind of code that is right at every event, and staff who have
            never seen one need to know that is what they are looking at. */}
        {outcome.lifetime && (
          <div className="mt-3 flex flex-col items-center gap-1">
            <p className="t-label rounded-full border-2 border-white bg-black/30 px-4 py-2 text-[13px]">
              Lifetime pass · {outcome.lifetime.number}
            </p>
            {!outcome.ticket && (
              <p className="t-display mt-3 text-[28px] leading-[31px] normal-case">
                {outcome.lifetime.holderName}
              </p>
            )}
          </div>
        )}

        {outcome.ticket ? (
          <>
            <p className="t-display mt-3 text-[28px] leading-[31px] normal-case">
              {outcome.ticket.attendeeName ?? "No name given"}
            </p>
            {/* On every result, admitted or not: the moment this matters most
                is the one where the scan came back wrong. */}
            <p className="mt-2">
              <AccessBadge level={outcome.ticket.accessLevel} />
            </p>

            {/* Who put them on the list. This is what a manager decides on
                when a guest-list name comes back wrong. */}
            {outcome.ticket.invitedByName && (
              <p className="mt-2 text-[17px]">
                Invited by {outcome.ticket.invitedByName}
              </p>
            )}

            <p className="text-[17px] text-white/85">
              {outcome.ticket.tierName}
            </p>
            <p className="font-mono text-[13px] text-white/60">
              {outcome.ticket.ticketNumber} · {outcome.ticket.positionInOrder}
              {outcome.ticket.isComp ? " · comp" : ""}
            </p>
            {!outcome.ticket.attendeeName && outcome.ticket.buyerName && (
              <p className="font-mono text-[13px] text-white/60">
                Bought by {outcome.ticket.buyerName}
              </p>
            )}
          </>
        ) : (
          <p className="text-[17px] text-white/85">{outcome.message}</p>
        )}

        {outcome.previousAdmission && (
          <div className={`mt-4 ${resultPanelClass}`}>
            <p className="t-label text-[12px]">Already scanned</p>
            <p className="t-display mt-2 text-[20px] normal-case">
              {formatTimeAgo(new Date(outcome.previousAdmission.at))}
            </p>
            <p className="mt-1 text-[15px] text-white/85">
              {outcome.previousAdmission.deviceLabel
                ? `On ${outcome.previousAdmission.deviceLabel}`
                : "Scanned"}
              {outcome.previousAdmission.scannedByName
                ? ` by ${outcome.previousAdmission.scannedByName}`
                : ""}
            </p>
            {outcome.previousAdmission.admissionCount > 1 && (
              <p className="mt-1 text-[13px] text-white/75">
                {outcome.previousAdmission.admissionCount} admissions on record
              </p>
            )}
          </div>
        )}

        {outcome.previousDenial && (
          <div className="mt-4 flex w-full justify-center">
            <DenialCard
              heading={
                outcome.result === "DENIED" ? "Refused" : "Refused earlier"
              }
              reason={outcome.previousDenial.reason}
              note={outcome.previousDenial.note}
              at={new Date(outcome.previousDenial.at)}
              scannedByName={outcome.previousDenial.scannedByName}
              deviceLabel={outcome.previousDenial.deviceLabel}
            />
          </div>
        )}

        {/* Without this the name above is decoration. A locked ticket is one
            where the person holding it is supposed to be the person named on
            it, and only the door can check that. */}
        {outcome.ticket?.nameLocked && outcome.ticket.attendeeName && (
          <div className={`mt-4 border border-white/55 ${resultPanelClass}`}>
            <p className="t-label text-[12px]">Photo ID</p>
            <p className="mt-1.5 text-[15px] text-white/85">
              This ticket is in the name of {outcome.ticket.attendeeName}
            </p>
          </div>
        )}

        {outcome.isR18 && outcome.admit && (
          <div className={`mt-4 border border-white/50 ${resultPanelClass}`}>
            <p className="t-label text-[12px]">R18 · Check ID</p>
          </div>
        )}

        {/* In the body rather than the action stack at the bottom: reading a
            ticket's past changes nothing, and that stack is reserved for the
            buttons that do. */}
        {outcome.ticket && (
          <button
            type="button"
            onClick={() => setStep("history")}
            className="t-label mt-4 inline-flex items-center gap-2 rounded-full bg-black/20 px-4 py-2.5 text-[11px]"
          >
            <History className="size-3.5" aria-hidden />
            Ticket history
          </button>
        )}
      </div>

      <div className="space-y-2 p-4 pb-6">
        {showDeny && (
          <ExceptionAction
            variant="outline"
            hint="Asks why, and records it against your name"
            onClick={() => setStep("deny")}
          >
            Refuse entry
          </ExceptionAction>
        )}

        {showOverride && (
          <ExceptionAction
            hint={
              outcome.result === "PREVIOUSLY_DENIED"
                ? "Overrides a refusal by another staff member"
                : "Records an override against your name"
            }
            onClick={() => setStep("confirm-admit")}
          >
            Let them in anyway
          </ExceptionAction>
        )}

        {/* The prompts above tell staff to check ID; this is the button that
            lets them do it without losing the ticket they are standing on.
            Offered for the two cases that ask for it, an R18 event and a
            ticket whose name is meant to be the person holding it, because a
            button on every scan is a button nobody reads. */}
        {onCheckId &&
          outcome.ticket &&
          (outcome.isR18 || outcome.ticket.nameLocked) && (
            <SideAction
              onClick={() => {
                const ticket = outcome.ticket;
                if (ticket) onCheckId(ticket.id, ticket.attendeeName);
              }}
            >
              Check their ID
            </SideAction>
          )}

        {onFindOnList && (
          <SideAction onClick={() => onFindOnList(findQuery)}>
            Find them on the list
          </SideAction>
        )}

        {/* Always last, always white, always harmless. */}
        <SafeAction onClick={onDismiss}>Next</SafeAction>
      </div>
    </div>
  );
}

/**
 * The second tap on "Admit anyway".
 *
 * It restates what the scan already found, because the manager tapping this is
 * overruling it — either a ticket that has been through the door once already
 * or somebody another staff member turned away, and in the second case they
 * deserve to see that person's reason before they undo it.
 */
function ConfirmAdmit({
  outcome,
  pending,
  onCancel,
  onConfirm,
}: {
  outcome: ScanOutcome;
  pending: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  const refused = outcome.result === "PREVIOUSLY_DENIED";

  return (
    <div className="bg-warning-solid fixed inset-0 z-50 flex flex-col pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)] text-white">
      <div className="flex min-h-0 flex-1 flex-col items-center overflow-y-auto px-6 py-8 text-center [&>*:first-child]:mt-auto [&>*:last-child]:mb-auto">
        <p className="t-heading text-[34px]">Admit anyway?</p>

        <p className="mt-4 max-w-sm text-[17px] text-white/90">
          {refused
            ? "Another staff member turned this person away. Letting them in now overrides that."
            : "This ticket has already been used to get in. If it's been shared, you're letting in a second person on one ticket."}
        </p>

        {outcome.ticket && (
          <>
            <p className="t-display mt-6 text-[24px] normal-case">
              {outcome.ticket.attendeeName ??
                outcome.ticket.buyerName ??
                outcome.ticket.ticketNumber}
            </p>
            {outcome.ticket.invitedByName && (
              <p className="mt-1 text-[15px] text-white/80">
                Invited by {outcome.ticket.invitedByName}
              </p>
            )}
          </>
        )}

        {outcome.previousDenial && (
          <div className="mt-6 flex w-full justify-center">
            <DenialCard
              heading="Refused"
              reason={outcome.previousDenial.reason}
              note={outcome.previousDenial.note}
              at={new Date(outcome.previousDenial.at)}
              scannedByName={outcome.previousDenial.scannedByName}
              deviceLabel={outcome.previousDenial.deviceLabel}
            />
          </div>
        )}

        {outcome.previousAdmission && (
          <div className={`mt-6 ${resultPanelClass}`}>
            <p className="t-display text-[18px] normal-case">
              Admitted {formatTimeAgo(new Date(outcome.previousAdmission.at))}
            </p>
            <p className="mt-1 text-[13px] text-white/75">
              {outcome.previousAdmission.scannedByName
                ? `by ${outcome.previousAdmission.scannedByName}`
                : "by an unknown scanner"}
              {outcome.previousAdmission.deviceLabel
                ? ` on ${outcome.previousAdmission.deviceLabel}`
                : ""}
            </p>
          </div>
        )}

        <p className="mt-6 text-[13px] text-white/80">
          This is recorded against your name.
        </p>
      </div>

      <div className="space-y-3 p-5 pb-8">
        <ExceptionAction onClick={onConfirm} disabled={pending}>
          {pending ? "Admitting…" : "Yes, let them in"}
        </ExceptionAction>
        <SafeAction onClick={onCancel} disabled={pending}>
          Cancel
        </SafeAction>
      </div>
    </div>
  );
}
