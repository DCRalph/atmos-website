"use client";

import { useState } from "react";

import { api } from "~/trpc/react";
import { PrimaryAction } from "~/components/door/controls";
import { Caption, Chips, Eyebrow, fieldClass } from "~/components/door/ui";
import { IdResultScreen, type IdOutcome } from "~/components/door/id-result";
import { playFeedback } from "~/components/door/feedback";
import { ID_DOCUMENTS } from "~/lib/ticketing/id-documents";

/**
 * Checking somebody's ID.
 *
 * Staff read the card and type what is on it; everything after that — the age
 * arithmetic in the venue's timezone, the ban list, whether the name matches
 * the ticket, whether the document is even accepted evidence of age in New
 * Zealand — is the server's job and is the same however these fields arrived.
 *
 * **There is no camera here on purpose.** Reading a licence off a photograph is
 * a specialist job and the home-grown attempt was not good enough to put in
 * front of a queue. That work belongs to an ID SDK, and when one is chosen it
 * fills in this same form and submits it — see `~/lib/ticketing/id-reading`,
 * which is the seam, and `docs/ticketing/ID-CHECKS.md` for the options.
 *
 * Typing is slower than scanning and nobody pretends otherwise. It is also
 * exact, which the scanning was not.
 */
export function IdPanel({
  eventId,
  isManager,
  ticketId,
  attendeeName,
  onDone,
}: {
  eventId: string;
  isManager: boolean;
  /** Called after the result is dismissed, when this check was one step in
   *  a longer job (an ID check off a scan result). */
  onDone?: () => void;
  /** Present when this was opened from a scan result, which enables the
   *  name comparison and the "already used tonight" check. */
  ticketId?: string;
  attendeeName?: string | null;
}) {
  const [outcome, setOutcome] = useState<IdOutcome | null>(null);
  const [documentType, setDocumentType] =
    useState<(typeof ID_DOCUMENTS)[number]["value"]>("NZ_DRIVER_LICENCE");
  const [fullName, setFullName] = useState("");
  const [birth, setBirth] = useState("");
  const [documentNumber, setDocumentNumber] = useState("");

  const utils = api.useUtils();
  // "How many IDs did you check, and how many did you turn away" is what a
  // licensing inspector asks the following week, and it is a much easier
  // question to answer from the door than from the database.
  const tally = api.door.idCheckSummary.useQuery({ eventId });

  const check = api.door.checkId.useMutation({
    onSuccess: (result) => {
      setOutcome(result);
      void utils.door.idCheckSummary.invalidate();
      playFeedback(
        result.ok
          ? "success"
          : result.result === "BANNED" || result.result === "UNDERAGE"
            ? "error"
            : "warn",
      );
    },
  });

  const dateOfBirth = toIsoDate(birth);
  const ready = fullName.trim().length > 1 && dateOfBirth !== null;

  const reset = () => {
    setOutcome(null);
    setFullName("");
    setBirth("");
    setDocumentNumber("");
  };

  return (
    <>
      <div className="space-y-4">
        <div className="space-y-2">
          <Eyebrow>Which document</Eyebrow>
          <Chips
            value={documentType}
            onChange={setDocumentType}
            options={ID_DOCUMENTS.map(
              (option) => [option.value, option.label] as const,
            )}
            className="grid grid-cols-2 gap-2"
            chipClassName="h-11 whitespace-normal px-2 text-center leading-tight"
          />
        </div>

        <IdField label="Name, as printed">
          <input
            value={fullName}
            onChange={(event) => setFullName(event.target.value)}
            placeholder="Jane Anne Smith"
            autoComplete="off"
            autoCapitalize="words"
            className={fieldClass}
          />
        </IdField>

        <IdField label="Date of birth, day/month/year">
          <input
            value={birth}
            onChange={(event) => setBirth(event.target.value)}
            inputMode="numeric"
            placeholder="15/01/1990"
            autoComplete="off"
            className={fieldClass}
          />
        </IdField>

        <IdField label="Document number, optional">
          <input
            value={documentNumber}
            onChange={(event) =>
              setDocumentNumber(event.target.value.toUpperCase())
            }
            placeholder="AB123456"
            autoComplete="off"
            className={fieldClass}
          />
          <Caption>Optional, but it&apos;s how we know them again.</Caption>
        </IdField>

        <PrimaryAction
          onClick={() => {
            if (!dateOfBirth) return;
            check.mutate({
              eventId,
              ticketId,
              reading: {
                documentType,
                fullName: fullName.trim(),
                dateOfBirth,
                documentNumber: documentNumber.trim() || undefined,
              },
            });
          }}
          disabled={!ready || check.isPending}
        >
          {check.isPending
            ? "Checking…"
            : ready
              ? "Check this person"
              : "Name and birthday first"}
        </PrimaryAction>

        {tally.data && tally.data.checked > 0 ? (
          <Caption className="text-center tabular-nums">
            {tally.data.checked} ID
            {tally.data.checked === 1 ? "" : "s"} checked tonight
            {tally.data.underage > 0
              ? ` · ${tally.data.underage} underage`
              : ""}
            {tally.data.banned > 0 ? ` · ${tally.data.banned} banned` : ""}
          </Caption>
        ) : null}

        {/* IPP3: the person handing over the card is entitled to know what is
            being taken and why, before it is taken. Staff can turn the screen
            round. */}
        <p className="pt-2 text-center text-[12px] leading-[17px] text-white/45">
          We record the name, date of birth and document number from the ID to
          check age and entry bans. It&apos;s deleted after 90 days unless
          there&apos;s a ban.
        </p>
      </div>

      {outcome ? (
        <IdResultScreen
          eventId={eventId}
          outcome={outcome}
          ticketId={ticketId}
          attendeeName={attendeeName}
          isManager={isManager}
          onDismiss={() => {
            reset();
            onDone?.();
          }}
        />
      ) : null}
    </>
  );
}

function IdField({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <label className="block space-y-1.5">
      <Eyebrow>{label}</Eyebrow>
      {children}
    </label>
  );
}

/**
 * `15/01/1990` → `1990-01-15`.
 *
 * Day-first, with no cleverness about the American order: somebody typing into
 * a New Zealand door app, under a label that says day/month, means day/month.
 */
function toIsoDate(value: string): string | null {
  const match = /^(\d{1,2})\s*[/.\-\s]\s*(\d{1,2})\s*[/.\-\s]\s*(\d{4})$/.exec(
    value.trim(),
  );
  if (!match) return null;

  const day = Number(match[1]);
  const month = Number(match[2]);
  const year = Number(match[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;

  // Rejects the 31st of February and friends, which `Date` would otherwise
  // roll forward into March and hand back as a date nobody typed.
  const probe = new Date(Date.UTC(year, month - 1, day));
  if (probe.getUTCMonth() !== month - 1 || probe.getUTCDate() !== day) {
    return null;
  }

  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}
