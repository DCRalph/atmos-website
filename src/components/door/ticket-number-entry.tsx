"use client";

import { useState } from "react";

import { Caption, Eyebrow, ticketFieldClass } from "~/components/door/ui";

/**
 * Typing a ticket number instead of scanning it.
 *
 * The fallback that saves the night: a smashed screen, a flat battery, a
 * printout, a camera that won't focus in the dark. It backs both the Manual
 * tab (where it checks somebody in) and the Check tab (where it only looks
 * them up), so the field, the placeholder and the hint about where the number
 * is printed stay identical in both. Staff learn it once.
 */
export function TicketNumberEntry({
  label = "Ticket number",
  pending,
  submitLabel,
  pendingLabel,
  autoFocus = false,
  onSubmit,
}: {
  label?: string;
  pending: boolean;
  submitLabel: string;
  pendingLabel: string;
  autoFocus?: boolean;
  onSubmit: (ticketNumber: string) => void;
}) {
  const [value, setValue] = useState("");
  const ready = value.trim().length >= 3;

  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        if (!ready) return;
        onSubmit(value.trim());
        setValue("");
      }}
    >
      <label className="block space-y-1.5">
        <Eyebrow>{label}</Eyebrow>
        <input
          value={value}
          onChange={(e) => setValue(e.target.value.toUpperCase())}
          placeholder="ATN-4F7K2X-03"
          autoCapitalize="characters"
          autoComplete="off"
          spellCheck={false}
          autoFocus={autoFocus}
          className={ticketFieldClass}
        />
        <Caption>It&apos;s printed under the QR on their ticket.</Caption>
      </label>

      <button
        type="submit"
        disabled={pending || !ready}
        className="t-label flex h-11.5 w-full items-center justify-center rounded-full bg-white text-[12px] text-black disabled:opacity-40"
      >
        {pending ? pendingLabel : submitLabel}
      </button>
    </form>
  );
}
