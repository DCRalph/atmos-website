"use client";

import { useMemo, useState } from "react";
import { Minus, Plus } from "lucide-react";
import { toast } from "sonner";

import { api } from "~/trpc/react";
import { Button } from "~/components/site/ui";
import {
  Caption,
  Chips,
  Eyebrow,
  Loading,
  Notice,
  Pill,
  cardClass,
  fieldClass,
} from "~/components/door/ui";
import { formatNZD } from "~/lib/ticketing/money";
import { useAccessLevels } from "~/hooks/use-access-levels";
import { cn } from "~/lib/utils";

type PaymentMethod = "CASH" | "TERMINAL";

/** Rows rather than chips, as in the app, so each can say what it records. */
const METHODS = [
  { value: "CASH", label: "Cash", hint: "Recorded as already paid" },
  { value: "TERMINAL", label: "Eftpos", hint: "Recorded as already paid" },
] as const satisfies readonly {
  value: PaymentMethod;
  label: string;
  hint: string;
}[];

/**
 * Selling to somebody standing at the door with no ticket.
 *
 * The money has already changed hands by the time this is used — the staffer
 * has taken the cash or run the card on a terminal — so this is a record of a
 * sale, not a checkout. That's why there's no payment form and why it admits
 * them in the same breath by default: the person is walking in as it's tapped.
 *
 * Comping is a separate mode rather than a third payment method, because it is
 * a different act: nothing is drawn from a tier, a level is picked directly,
 * and the ticket goes out in somebody's name. Managers only, as before.
 */
export function SellPanel({
  eventId,
  deviceLabel,
  isManager,
  onSold,
}: {
  eventId: string;
  deviceLabel: string;
  isManager: boolean;
  onSold: () => void;
}) {
  const [mode, setMode] = useState<"SELL" | "COMP">("SELL");

  return (
    <div className="space-y-4">
      {isManager && (
        <Chips
          value={mode}
          onChange={setMode}
          options={[
            ["SELL", "Sell"],
            ["COMP", "Comp"],
          ]}
          className="grid grid-cols-2 gap-2"
          chipClassName="h-12 text-[12px]"
        />
      )}

      {mode === "COMP" ? (
        <CompForm eventId={eventId} deviceLabel={deviceLabel} onSold={onSold} />
      ) : (
        <SellForm eventId={eventId} deviceLabel={deviceLabel} onSold={onSold} />
      )}
    </div>
  );
}

function SellForm({
  eventId,
  deviceLabel,
  onSold,
}: {
  eventId: string;
  deviceLabel: string;
  onSold: () => void;
}) {
  const [quantities, setQuantities] = useState<Record<string, number>>({});
  const [method, setMethod] = useState<PaymentMethod>("CASH");
  const [buyerName, setBuyerName] = useState("");
  const [buyerEmail, setBuyerEmail] = useState("");
  const [admitNow, setAdmitNow] = useState(true);
  const [receipt, setReceipt] = useState<{
    heading: string;
    detail: string;
    reference: string;
    admitted: boolean;
  } | null>(null);

  const tiers = api.door.sellableTiers.useQuery({ eventId });

  const lines = useMemo(
    () =>
      Object.entries(quantities)
        .filter(([, quantity]) => quantity > 0)
        .map(([tierId, quantity]) => ({ tierId, quantity })),
    [quantities],
  );

  const totalCents = useMemo(
    () =>
      lines.reduce((sum, line) => {
        const tier = tiers.data?.find((entry) => entry.id === line.tierId);
        return sum + (tier?.priceCents ?? 0) * line.quantity;
      }, 0),
    [lines, tiers.data],
  );

  // A group tier's purchase is several tickets.
  const ticketCount = lines.reduce(
    (sum, line) =>
      sum +
      line.quantity *
        (tiers.data?.find((entry) => entry.id === line.tierId)?.groupSize ?? 1),
    0,
  );

  const sell = api.door.sellAtDoor.useMutation({
    onSuccess: (result) => {
      setReceipt({
        heading: result.admittedNow ? "Sold and in" : "Sold",
        detail: `${result.ticketCount === 1 ? "1 ticket" : `${result.ticketCount} tickets`} · ${formatNZD(totalCents)} ${method === "CASH" ? "cash" : "card"}`,
        reference: `Order ${result.orderNumber}`,
        admitted: result.admittedNow,
      });
      setQuantities({});
      setBuyerName("");
      setBuyerEmail("");
      onSold();
    },
    onError: (error) => toast.error(error.message),
  });

  if (receipt) {
    return <Receipt receipt={receipt} onDone={() => setReceipt(null)} />;
  }

  if (tiers.isPending) return <Loading />;

  const available = (tiers.data ?? []).filter((tier) => tier.remaining > 0);
  // The door allocation: tickets held back for the door in door-only tiers.
  const doorTiers = (tiers.data ?? []).filter((tier) => tier.doorOnly);
  const doorLeft = doorTiers.reduce(
    (sum, tier) => sum + tier.remaining * tier.groupSize,
    0,
  );

  if (available.length === 0) {
    return doorTiers.length > 0 ? (
      <Notice
        title="Door allocation sold out"
        detail="Every ticket held back for the door has gone."
      />
    ) : (
      <Notice title="Nothing left to sell" detail="Every tier is out." />
    );
  }

  return (
    <div className="space-y-4">
      {doorTiers.length > 0 ? (
        <div className="flex items-center gap-2">
          <Pill tone={doorLeft > 0 ? "accent" : "warn"}>Door allocation</Pill>
          <Caption className="tabular-nums">
            {doorLeft === 1 ? "1 ticket left" : `${doorLeft} tickets left`}
          </Caption>
        </div>
      ) : null}

      <ul className="space-y-2">
        {available.map((tier) => {
          const quantity = quantities[tier.id] ?? 0;
          return (
            <li
              key={tier.id}
              className={cn(cardClass, "flex items-center gap-3 p-3")}
            >
              <div className="min-w-0 flex-1">
                <p className="truncate text-[15px] font-semibold">
                  {tier.name}
                </p>
                <Caption>
                  {tier.priceCents === 0 ? "Free" : formatNZD(tier.priceCents)}{" "}
                  {tier.groupSize > 1 ? `· group of ${tier.groupSize} ` : ""}·{" "}
                  {tier.remaining} left
                </Caption>
              </div>
              <Stepper
                name={tier.name}
                value={quantity}
                max={Math.min(tier.remaining, 20)}
                onChange={(next) =>
                  setQuantities((current) => ({ ...current, [tier.id]: next }))
                }
              />
            </li>
          );
        })}
      </ul>

      {/* Pinned rather than scrolled, as in the app: an event with a dozen
          tiers must not push the way to take the money under the fold. */}
      {ticketCount > 0 && (
        <div className="sticky bottom-0 -mx-4 space-y-3 border-t-2 border-white/10 bg-black px-4 pt-4 pb-[calc(env(safe-area-inset-bottom)+1rem)]">
          <Eyebrow>How are they paying?</Eyebrow>
          <div className="space-y-2">
            {METHODS.map((entry) => {
              const active = method === entry.value;
              return (
                <button
                  key={entry.value}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  onClick={() => setMethod(entry.value)}
                  className={cn(
                    "flex min-h-13 w-full flex-col justify-center rounded-md border-2 px-3 py-2 text-left transition-colors duration-200",
                    active
                      ? "border-white bg-white text-black"
                      : "border-white/10 text-white",
                  )}
                >
                  <span className="text-[15px] font-bold">{entry.label}</span>
                  <span
                    className={cn(
                      "text-[12px]",
                      active ? "text-black/60" : "text-white/45",
                    )}
                  >
                    {entry.hint}
                  </span>
                </button>
              );
            })}
          </div>

          <div className="flex items-baseline justify-between border-y-2 border-white/10 py-3 text-[15px] font-bold">
            <span>
              {ticketCount === 1 ? "1 ticket" : `${ticketCount} tickets`}
            </span>
            <span className="tabular-nums">{formatNZD(totalCents)}</span>
          </div>

          <details className="text-[13px]">
            <summary className="cursor-pointer text-white/45">
              Email them a copy (optional)
            </summary>
            <div className="mt-3 space-y-2">
              <input
                aria-label="Name"
                placeholder="Name"
                value={buyerName}
                onChange={(e) => setBuyerName(e.target.value)}
                className={fieldClass}
                autoComplete="off"
              />
              <input
                aria-label="Email"
                placeholder="Email"
                type="email"
                value={buyerEmail}
                onChange={(e) => setBuyerEmail(e.target.value)}
                className={fieldClass}
                autoComplete="off"
              />
            </div>
          </details>

          <AdmitNow checked={admitNow} onChange={setAdmitNow} />

          <Button
            className="w-full"
            disabled={sell.isPending}
            onClick={() =>
              sell.mutate({
                eventId,
                lines,
                paymentMethod: method,
                buyerName: buyerName.trim() || undefined,
                buyerEmail: buyerEmail.trim() || undefined,
                deviceLabel: deviceLabel || undefined,
                admitNow,
              })
            }
          >
            {sell.isPending
              ? "Issuing…"
              : `Took ${formatNZD(totalCents)}, issue ${ticketCount === 1 ? "ticket" : "tickets"}`}
          </Button>
        </div>
      )}
    </div>
  );
}

/** Minus, count, plus. Capped at what's left, or 20, whichever is lower. */
function Stepper({
  name,
  value,
  max,
  onChange,
}: {
  name: string;
  value: number;
  max: number;
  onChange: (next: number) => void;
}) {
  const step =
    "grid size-10 place-items-center rounded-md border-2 border-white/20 disabled:opacity-35";
  return (
    <div className="flex shrink-0 items-center gap-2">
      <button
        type="button"
        aria-label={`One fewer ${name}`}
        disabled={value === 0}
        onClick={() => onChange(Math.max(0, value - 1))}
        className={step}
      >
        <Minus className="size-4" strokeWidth={3} />
      </button>
      <span
        className="min-w-7 text-center text-[17px] font-bold tabular-nums"
        aria-live="polite"
        aria-label={`${value} ${name}`}
      >
        {value}
      </span>
      <button
        type="button"
        aria-label={`One more ${name}`}
        disabled={value >= max}
        onClick={() => onChange(Math.min(max, value + 1))}
        className={step}
      >
        <Plus className="size-4" strokeWidth={3} />
      </button>
    </div>
  );
}

/**
 * Giving somebody a ticket at the door.
 *
 * No tier list: the ticket is minted, so the only questions are who it's for
 * and what it gets them past. The name is the point — it goes on the ticket
 * and the door reads it back on every scan.
 */
function CompForm({
  eventId,
  deviceLabel,
  onSold,
}: {
  eventId: string;
  deviceLabel: string;
  onSold: () => void;
}) {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const levels = useAccessLevels();
  const [level, setLevel] = useState("GUEST");
  const [admitNow, setAdmitNow] = useState(true);
  const [overage, setOverage] = useState<string | null>(null);
  const [receipt, setReceipt] = useState<{
    heading: string;
    detail: string;
    reference: string;
    admitted: boolean;
  } | null>(null);

  const comp = api.door.compAtDoor.useMutation({
    onSuccess: (result) => {
      setReceipt({
        heading: result.admittedNow ? "Comped and in" : "Comped",
        detail: `${name} · ${levels.level(level).label}`,
        reference: result.hostTicketNumber,
        admitted: result.admittedNow,
      });
      setName("");
      setEmail("");
      setOverage(null);
      onSold();
    },
    onError: (error) => {
      // Over the cap or the allowance. A warning, never a refusal.
      if (error.data?.code === "PRECONDITION_FAILED") {
        setOverage(error.message);
        return;
      }
      toast.error(error.message);
    },
  });

  const submit = (acknowledge: boolean) =>
    comp.mutate({
      eventId,
      recipientName: name.trim(),
      recipientEmail: email.trim() || undefined,
      accessLevel: level,
      deviceLabel: deviceLabel || undefined,
      admitNow,
      acknowledge,
    });

  if (receipt) {
    return <Receipt receipt={receipt} onDone={() => setReceipt(null)} />;
  }

  if (overage) {
    return (
      <div className="bg-warning-soft space-y-4 rounded-tr-2xl rounded-b-2xl p-5">
        <p className="t-display text-warning text-[17px]">Over the line</p>
        <p className="text-[15px] text-white/85">{overage}</p>
        <div className="grid grid-cols-2 gap-2">
          <Button variant="outline" onClick={() => setOverage(null)}>
            Cancel
          </Button>
          <Button disabled={comp.isPending} onClick={() => submit(true)}>
            {comp.isPending ? "Issuing…" : "Comp anyway"}
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <label className="block space-y-1.5">
        <Eyebrow>Who&apos;s it for</Eyebrow>
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          className={fieldClass}
          placeholder="Name on the door"
          autoComplete="off"
        />
        <Caption>
          Goes on the ticket for good. It&apos;s what you check their ID
          against.
        </Caption>
      </label>

      <div className="space-y-2">
        <Eyebrow>What does it get them past?</Eyebrow>
        <Chips
          value={level}
          onChange={setLevel}
          options={levels.active.map(
            (option) => [option.code, option.short] as const,
          )}
          className="grid grid-cols-3 gap-2"
          chipClassName="h-12 text-[12px]"
        />
      </div>

      <details className="text-[13px]">
        <summary className="cursor-pointer text-white/45">
          Email it to them (optional)
        </summary>
        <input
          aria-label="Email"
          placeholder="Email"
          type="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          className={cn(fieldClass, "mt-3")}
          autoComplete="off"
        />
      </details>

      <AdmitNow checked={admitNow} onChange={setAdmitNow} />

      <Caption className="text-warning">
        Comped: no money taken, and it&apos;s logged against your name.
      </Caption>

      <Button
        className="w-full"
        disabled={comp.isPending || name.trim().length === 0}
        onClick={() => submit(false)}
      >
        {comp.isPending ? "Issuing…" : "Comp a ticket"}
      </Button>
    </div>
  );
}

function AdmitNow({
  checked,
  onChange,
}: {
  checked: boolean;
  onChange: (value: boolean) => void;
}) {
  return (
    <label className="flex cursor-pointer items-center gap-2 text-[15px] text-white/65">
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        className="size-4 accent-white"
      />
      Let them in now
    </label>
  );
}

function Receipt({
  receipt,
  onDone,
}: {
  receipt: {
    heading: string;
    detail: string;
    reference: string;
    admitted: boolean;
  };
  onDone: () => void;
}) {
  return (
    <Notice
      title={receipt.heading}
      detail={`${receipt.detail} · ${receipt.reference}. ${
        receipt.admitted
          ? "They're counted as inside."
          : "Not admitted yet. Scan them or admit from the list."
      }`}
      action={<Button onClick={onDone}>Next</Button>}
    />
  );
}
