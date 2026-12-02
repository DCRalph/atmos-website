"use client";

import { useState } from "react";
import { Minus } from "lucide-react";
import { toast } from "sonner";

import { api } from "~/trpc/react";
import { Button } from "~/components/site/ui";
import { DiscountSheet } from "~/components/door/discount-sheet";
import { SaleDone } from "~/components/door/sale-done";
import {
  Caption,
  Chip,
  Chips,
  Eyebrow,
  Loading,
  Notice,
  Pill,
  fieldClass,
} from "~/components/door/ui";
import { useAccessLevels } from "~/hooks/use-access-levels";
import { useLocalStorage } from "~/hooks/use-local-storage";
import {
  doorAdjustmentLabel,
  doorDiscountCents,
  doorSaleTotalCents,
  formatDollars,
  type DoorAdjustment,
  type DoorDiscount,
} from "~/lib/ticketing/door-discount";
import { cn } from "~/lib/utils";

type PaymentMethod = "CASH" | "TERMINAL";

/** The quick discounts, one tap each. Anything else is the keypad. */
const QUICK: readonly { label: string; adjustment: DoorAdjustment }[] = [
  { label: "−10%", adjustment: { kind: "percent", basisPoints: 1000 } },
  { label: "−$5", adjustment: { kind: "amount", cents: 500 } },
];
const FREE: DoorAdjustment = { kind: "price", cents: 0 };

/**
 * Selling to somebody at the door with no ticket.
 *
 * Built to be three taps on a busy line, as in the app: a tier tile (each tap
 * adds one), then the charge button. The payment method used last is already
 * picked, the charge button never moves, and a finished sale goes straight
 * back to the scanner.
 *
 * Cash and eftpos are a *record* of a sale that already happened: the staffer
 * took the money before pressing anything, so `sellAtDoor` mints and admits in
 * one call. Tap to Pay is the app's alone; it needs the phone's NFC.
 *
 * Discounts and custom prices are an adjustment, not a total: the server
 * works the price out again from the same adjustment (`door-discount.ts`), so
 * what this screen shows is what gets charged. Anybody can discount; only a
 * manager can take a sale to nothing.
 *
 * Comping is a separate mode rather than a payment method, because it is a
 * different act: nothing is drawn from a tier, a level is picked directly,
 * and the ticket goes out in somebody's name. Managers only.
 */
export function SellPanel({
  eventId,
  deviceLabel,
  isManager,
  onSold,
  onDone,
}: {
  eventId: string;
  deviceLabel: string;
  isManager: boolean;
  /** Refreshes what a sale changes: the headcount, the list, the feed. */
  onSold: () => void;
  /** Back to the scanner once the answer has been seen. */
  onDone: () => void;
}) {
  const [mode, setMode] = useState<"SELL" | "COMP">("SELL");
  const [done, setDone] = useState<{ heading: string; detail: string } | null>(
    null,
  );

  const finish = (sold: { heading: string; detail: string }) => {
    onSold();
    setDone(sold);
  };

  return (
    <div className="space-y-3">
      {isManager && (
        <Chips
          value={mode}
          onChange={setMode}
          options={[
            ["SELL", "Sell"],
            ["COMP", "Comp"],
          ]}
        />
      )}

      {mode === "COMP" ? (
        <CompForm
          eventId={eventId}
          deviceLabel={deviceLabel}
          onIssued={finish}
        />
      ) : (
        <SellForm
          eventId={eventId}
          deviceLabel={deviceLabel}
          isManager={isManager}
          onSold={finish}
        />
      )}

      {done ? (
        <SaleDone
          heading={done.heading}
          detail={done.detail}
          onNext={() => {
            setDone(null);
            onDone();
          }}
        />
      ) : null}
    </div>
  );
}

function SellForm({
  eventId,
  deviceLabel,
  isManager,
  onSold,
}: {
  eventId: string;
  deviceLabel: string;
  isManager: boolean;
  onSold: (done: { heading: string; detail: string }) => void;
}) {
  const [quantities, setQuantities] = useState<Record<string, number>>({});
  const [discount, setDiscount] = useState<DoorDiscount | null>(null);
  const [editingDiscount, setEditingDiscount] = useState(false);
  /** The Custom amount tile's price, which stands in for the whole cart. */
  const [customPrice, setCustomPrice] = useState<DoorDiscount | null>(null);
  const [editingCustom, setEditingCustom] = useState(false);
  // Remembered between sales and between nights: most doors take one way all
  // night, so it should already be picked.
  const [storedMethod, setMethod] = useLocalStorage(
    "atmos.door.paymentMethod",
    "CASH",
  );
  const method: PaymentMethod =
    storedMethod === "TERMINAL" ? "TERMINAL" : "CASH";

  const tiers = api.door.sellableTiers.useQuery({ eventId });
  const utils = api.useUtils();

  const tierById = new Map((tiers.data ?? []).map((tier) => [tier.id, tier]));
  const available = (tiers.data ?? []).filter((tier) => tier.remaining > 0);
  /**
   * The ticket a Custom amount sale is issued as: the cheapest paid single
   * ticket, or any single one. It only decides which stock it comes out of;
   * the price is whatever the door typed.
   */
  const customTier =
    available.find((tier) => tier.groupSize === 1 && tier.priceCents > 0) ??
    available.find((tier) => tier.groupSize === 1);

  const cart = Object.entries(quantities)
    .filter(([, quantity]) => quantity > 0)
    .map(([tierId, quantity]) => ({ tierId, quantity }));
  // A Custom amount replaces the cart: it is one ticket at its own price.
  const custom = customPrice && customTier ? customPrice : null;
  const lines =
    custom && customTier ? [{ tierId: customTier.id, quantity: 1 }] : cart;
  const subtotalCents = lines.reduce(
    (sum, line) =>
      sum + (tierById.get(line.tierId)?.priceCents ?? 0) * line.quantity,
    0,
  );
  const offCents =
    discount && !custom
      ? doorDiscountCents(subtotalCents, discount.adjustment)
      : 0;
  const totalCents = custom
    ? doorSaleTotalCents(subtotalCents, custom.adjustment)
    : subtotalCents - offCents;
  // A group tier's purchase is several tickets.
  const ticketCount = lines.reduce(
    (sum, line) =>
      sum + line.quantity * (tierById.get(line.tierId)?.groupSize ?? 1),
    0,
  );
  // Sent only while it is worth something, so an emptied cart cannot carry a
  // stale discount into the next sale.
  const appliedDiscount =
    custom ?? (discount && offCents > 0 ? discount : undefined);

  const sell = api.door.sellAtDoor.useMutation();

  const add = (tierId: string, by: 1 | -1) => {
    const tier = tierById.get(tierId);
    if (!tier) return;
    const current = quantities[tierId] ?? 0;
    const next = Math.max(
      0,
      Math.min(Math.min(tier.remaining, 20), current + by),
    );
    // Picking a ticket goes back to selling tickets at their own price.
    setCustomPrice(null);
    setQuantities({ ...(custom ? {} : quantities), [tierId]: next });
  };

  // The door allocation: tickets held back for the door in door-only tiers.
  const doorTiers = (tiers.data ?? []).filter((tier) => tier.doorOnly);
  const doorLeft = doorTiers.reduce(
    (sum, tier) => sum + tier.remaining * tier.groupSize,
    0,
  );

  /** Cash or eftpos already taken, or a free sale: one call mints and admits. */
  const record = (paymentMethod: PaymentMethod, how: string) =>
    sell.mutate(
      {
        eventId,
        lines,
        paymentMethod,
        admitNow: true,
        deviceLabel: deviceLabel || undefined,
        discount: appliedDiscount,
      },
      {
        onSuccess: (result) => {
          setQuantities({});
          setDiscount(null);
          setCustomPrice(null);
          void utils.door.sellableTiers.invalidate({ eventId });
          onSold({
            heading: "Sold · In",
            detail: [
              plural(result.ticketCount, "ticket"),
              formatDollars(totalCents),
              how,
              `Order ${result.orderNumber}`,
            ].join(" · "),
          });
        },
        onError: (error) => toast.error(error.message),
      },
    );

  const charge = () => {
    if (ticketCount === 0) return;
    // Nothing to pay: a manager's free sale, recorded with its reason.
    if (totalCents === 0) return record("CASH", "Free");
    record(method, method === "CASH" ? "Cash" : "Eftpos");
  };

  const chargeLabel =
    ticketCount === 0
      ? "Tap a ticket to start"
      : totalCents === 0
        ? `Issue ${ticketCount === 1 ? "free ticket" : `${ticketCount} free tickets`}`
        : `Took ${formatDollars(totalCents)} ${method === "CASH" ? "cash" : "eftpos"}`;

  const quickActive = (adjustment: DoorAdjustment) =>
    discount != null &&
    JSON.stringify(discount.adjustment) === JSON.stringify(adjustment);
  const customActive =
    discount != null &&
    !QUICK.some((quick) => quickActive(quick.adjustment)) &&
    !quickActive(FREE);

  if (tiers.isPending) return <Loading />;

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
    <div className="space-y-3">
      {doorTiers.length > 0 ? (
        <div className="flex items-center gap-2">
          <Pill tone={doorLeft > 0 ? "accent" : "warn"}>Door allocation</Pill>
          <Caption className="tabular-nums">
            {plural(doorLeft, "ticket")} left
          </Caption>
        </div>
      ) : null}

      <div className="grid grid-cols-2 gap-2">
        {available.map((tier) => {
          const quantity = custom ? 0 : (quantities[tier.id] ?? 0);
          return (
            <Tile
              key={tier.id}
              selected={quantity > 0}
              onPress={() => add(tier.id, 1)}
              badge={quantity > 0 ? String(quantity) : undefined}
              onRemove={quantity > 0 ? () => add(tier.id, -1) : undefined}
              name={tier.name}
              price={
                tier.priceCents === 0 ? "Free" : formatDollars(tier.priceCents)
              }
              meta={[
                tier.groupSize > 1 ? `Group of ${tier.groupSize}` : null,
                `${tier.remaining} left`,
              ]
                .filter(Boolean)
                .join(" · ")}
            />
          );
        })}
        {/* Its own sale: one ticket at any price, higher than the ticket's
            as well as lower. Only offered where there is a single ticket to
            issue it as. */}
        {customTier ? (
          <Tile
            dashed={!custom}
            selected={custom != null}
            onPress={() => setEditingCustom(true)}
            badge={custom ? "1" : undefined}
            onRemove={custom ? () => setCustomPrice(null) : undefined}
            name="Custom amount"
            price={custom ? formatDollars(totalCents) : "$ …"}
            meta={custom ? custom.reason : "Type any price"}
          />
        ) : null}
      </div>

      {/* Pinned, not scrolled: an event with a dozen tiers must not push the
          way to take the money under the fold. */}
      <div className="sticky bottom-0 -mx-4 space-y-2 border-t border-white/10 bg-black px-4 pt-3 pb-[calc(env(safe-area-inset-bottom)+0.5rem)]">
        {/* No discounts on a Custom amount: its price is already what was
            asked for. */}
        <div
          className={cn(
            "-mx-4 flex [scrollbar-width:none] gap-1.5 overflow-x-auto px-4 [&::-webkit-scrollbar]:hidden",
            custom && "hidden",
          )}
        >
          {QUICK.map((quick) => (
            <Chip
              key={quick.label}
              tone="accent"
              selected={quickActive(quick.adjustment)}
              onClick={() =>
                setDiscount(
                  quickActive(quick.adjustment)
                    ? null
                    : {
                        adjustment: quick.adjustment,
                        reason: doorAdjustmentLabel(quick.adjustment),
                      },
                )
              }
            >
              {quick.label}
            </Chip>
          ))}
          {isManager ? (
            <Chip
              tone="accent"
              selected={quickActive(FREE)}
              onClick={() =>
                setDiscount(
                  quickActive(FREE)
                    ? null
                    : { adjustment: FREE, reason: "Free" },
                )
              }
            >
              Free
            </Chip>
          ) : null}
          <Chip
            tone="accent"
            selected={customActive}
            onClick={() => setEditingDiscount(true)}
          >
            {customActive && discount
              ? `${doorAdjustmentLabel(discount.adjustment)} · ${discount.reason}`
              : "Other…"}
          </Chip>
        </div>

        <div className="flex items-baseline justify-between py-1">
          <p className="t-label text-[11px] text-white/65">
            {ticketCount === 0 ? "Nothing yet" : plural(ticketCount, "ticket")}
          </p>
          <p className="flex items-baseline gap-2">
            {offCents > 0 ? (
              <span className="text-[13px] text-white/45 line-through">
                {formatDollars(subtotalCents)}
              </span>
            ) : null}
            <span className="t-display text-[26px] leading-7 tabular-nums">
              {formatDollars(totalCents)}
            </span>
          </p>
        </div>

        {totalCents > 0 || ticketCount === 0 ? (
          <div className="flex gap-2" role="radiogroup" aria-label="Payment">
            {(
              [
                ["CASH", "Cash"],
                ["TERMINAL", "Eftpos"],
              ] as const
            ).map(([value, label]) => (
              <button
                key={value}
                type="button"
                role="radio"
                aria-checked={method === value}
                onClick={() => setMethod(value)}
                className={cn(
                  "t-label h-[50px] flex-1 rounded-full border-2 text-[12px] transition-colors duration-200",
                  method === value
                    ? "border-white bg-white text-black"
                    : "border-white/10 text-white",
                )}
              >
                {label}
              </button>
            ))}
          </div>
        ) : null}

        <Button
          size="lg"
          className="w-full"
          disabled={ticketCount === 0 || sell.isPending}
          onClick={charge}
        >
          {sell.isPending ? "Issuing…" : chargeLabel}
        </Button>
      </div>

      {editingDiscount ? (
        <DiscountSheet
          subtotalCents={subtotalCents}
          initial={customActive ? discount : null}
          allowFree={isManager}
          onApply={setDiscount}
          onClose={() => setEditingDiscount(false)}
        />
      ) : null}

      {editingCustom && customTier ? (
        <DiscountSheet
          custom
          subtotalCents={customTier.priceCents}
          initial={custom}
          allowFree={isManager}
          onApply={setCustomPrice}
          onClose={() => setEditingCustom(false)}
        />
      ) : null}
    </div>
  );
}

function plural(count: number, noun: string): string {
  return `${count} ${noun}${count === 1 ? "" : "s"}`;
}

/** One tier: tap to add one. A minus appears once there is one to take off. */
function Tile({
  name,
  price,
  meta,
  badge,
  selected,
  dashed,
  onPress,
  onRemove,
}: {
  name: string;
  price: string;
  meta: string;
  badge?: string;
  selected: boolean;
  dashed?: boolean;
  onPress: () => void;
  onRemove?: () => void;
}) {
  return (
    <div className="relative">
      <button
        type="button"
        aria-label={`${name}, ${price}${badge ? `, ${badge} picked` : ""}`}
        onClick={onPress}
        className={cn(
          "flex min-h-26 w-full flex-col justify-between gap-2 rounded-2xl border-2 bg-white/[0.04] p-3 text-left active:opacity-75",
          selected ? "border-white" : "border-white/10",
          dashed && "border-dashed border-white/20",
        )}
      >
        <span className="line-clamp-2 pr-8 text-[15px] font-semibold">
          {name}
        </span>
        <span>
          <span
            className={cn(
              "t-display block text-[22px] leading-6",
              dashed && "text-white/45",
            )}
          >
            {price}
          </span>
          <span className="block truncate pr-9 text-[12px] text-white/45">
            {meta}
          </span>
        </span>
      </button>
      {badge ? (
        <span className="t-display pointer-events-none absolute top-2 right-2 grid h-7 min-w-7 place-items-center rounded-full bg-white px-2 text-[14px] text-black">
          {badge}
        </span>
      ) : null}
      {onRemove ? (
        <button
          type="button"
          aria-label={`One fewer ${name}`}
          onClick={onRemove}
          className="absolute right-2 bottom-2 grid size-[34px] place-items-center rounded-full border-2 border-white/20 bg-black"
        >
          <Minus className="size-4" strokeWidth={3} aria-hidden />
        </button>
      ) : null}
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
  onIssued,
}: {
  eventId: string;
  deviceLabel: string;
  onIssued: (done: { heading: string; detail: string }) => void;
}) {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const levels = useAccessLevels();
  const [level, setLevel] = useState("GUEST");
  const [admitNow, setAdmitNow] = useState(true);
  const [overage, setOverage] = useState<string | null>(null);

  const comp = api.door.compAtDoor.useMutation({
    onSuccess: (result) => {
      setName("");
      setEmail("");
      setOverage(null);
      onIssued({
        heading: result.admittedNow ? "Comped · In" : "Comped",
        detail: `${name} · ${levels.level(level).label} · Ticket ${result.hostTicketNumber}`,
      });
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
