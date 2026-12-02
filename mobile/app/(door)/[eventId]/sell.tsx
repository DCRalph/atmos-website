import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import * as Haptics from "expo-haptics";
import * as SecureStore from "expo-secure-store";
import { useLocalSearchParams, useRouter } from "expo-router";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Minus } from "lucide-react-native";

import {
  doorAdjustmentLabel,
  doorDiscountCents,
  doorSaleTotalCents,
  formatDollars,
  type DoorAdjustment,
  type DoorDiscount,
} from "~/lib/ticketing/door-discount";
import { api } from "@/lib/api";
import { useDoorSummary } from "@/lib/door";
import { labelArg, useDeviceLabel } from "@/lib/device-label";
import { useTapToPay } from "@/lib/tap-to-pay";
import {
  colors,
  fonts,
  keepIPhoneCase,
  radius,
  space,
  type,
} from "@/lib/theme";
import { Button, Caption, Loading, Notice, Pill } from "@/components/ui";
import { useDoorHeaderSpace } from "@/components/door/door-header";
import { TapToPaySheet } from "@/components/door/tap-to-pay";
import { TapToPayMark } from "@/components/door/tap-to-pay-mark";
import { CompForm } from "@/components/door/comp-form";
import { Chip, Chips } from "@/components/door/chips";
import { DiscountSheet } from "@/components/door/discount-sheet";
import { SaleDone } from "@/components/door/sale-done";

type PaymentMethod = "TAP_TO_PAY" | "CASH" | "TERMINAL";

/** The quick discounts, one tap each. Anything else is the keypad. */
const QUICK: readonly { label: string; adjustment: DoorAdjustment }[] = [
  { label: "−10%", adjustment: { kind: "percent", basisPoints: 1000 } },
  { label: "−$5", adjustment: { kind: "amount", cents: 500 } },
];
const FREE: DoorAdjustment = { kind: "price", cents: 0 };

/** Long enough for the payment sheet to finish sliding away. */
const SHEET_SETTLE_MS = 450;

/**
 * Selling to somebody at the door with no ticket.
 *
 * Built to be three taps on a busy line: a tier tile (each tap adds one), then
 * the charge button, then their card. The payment method used last is already
 * picked, the charge button never moves, and a finished sale goes straight
 * back to the scanner.
 *
 * Cash and eftpos are a *record* of a sale that already happened: the staffer
 * took the money before pressing anything, so nothing can fail between taking
 * it and issuing the ticket, and `sellAtDoor` mints in one call. Tap to Pay
 * moves the money inside this flow and can decline, so it runs through its own
 * two-step path where no ticket exists until the server has seen the payment
 * succeed.
 *
 * Discounts and custom prices are an adjustment, not a total: the server
 * works the price out again from the same adjustment (`door-discount.ts`), so
 * what this screen shows is what gets charged. Anybody can discount; only a
 * manager can take a sale to nothing.
 *
 * The layout is shaped by Apple's App Review checklist as much as by the door:
 *
 * - **5.2** Tap to Pay is first in the list of payment options, and the whole
 *   payment block is pinned to the bottom of the screen so it can never be
 *   scrolled off; an event with a dozen tiers must not push it under the fold.
 * - **5.3** the Tap to Pay option is *always* rendered, never greyed out and
 *   never hidden, whatever state the reader is in. Choosing it when the handset
 *   has not been set up opens the Terms and Conditions rather than failing.
 * - **5.4 / 1.9** it is called "Tap to Pay on iPhone", in full, every time.
 * - **5.5** the icon is Apple's own `wave.3.right.circle.fill` SF Symbol.
 */
export default function SellScreen() {
  const { eventId } = useLocalSearchParams<{ eventId: string }>();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const headerSpace = useDoorHeaderSpace();
  const [quantities, setQuantities] = useState<Record<string, number>>({});
  const [discount, setDiscount] = useState<DoorDiscount | null>(null);
  const [editingDiscount, setEditingDiscount] = useState(false);
  /** The Custom amount tile's price, which stands in for the whole cart. */
  const [customPrice, setCustomPrice] = useState<DoorDiscount | null>(null);
  const [editingCustom, setEditingCustom] = useState(false);
  const [method, setMethod] = usePaymentMethod();
  const [done, setDone] = useState<{
    heading: string;
    detail: string;
    receiptId?: string;
  } | null>(null);
  const [tapping, setTapping] = useState(false);
  const [mode, setMode] = useState<"SELL" | "COMP">("SELL");

  const { deviceLabel } = useDeviceLabel();
  const tapToPay = useTapToPay();
  const summary = useDoorSummary(eventId);
  const tiers = api.door.sellableTiers.useQuery({ eventId });
  const utils = api.useUtils();
  const isManager = summary.data?.isManager ?? false;

  const tierById = useMemo(
    () => new Map((tiers.data ?? []).map((tier) => [tier.id, tier])),
    [tiers.data],
  );
  const available = (tiers.data ?? []).filter((tier) => tier.remaining > 0);
  /**
   * The ticket a Custom amount sale is issued as: the cheapest paid single
   * ticket, or any single one. It only decides which stock it comes out of;
   * the price is whatever the door typed.
   */
  const customTier =
    available.find((tier) => tier.groupSize === 1 && tier.priceCents > 0) ??
    available.find((tier) => tier.groupSize === 1);

  const cart = useMemo(
    () =>
      Object.entries(quantities)
        .filter(([, quantity]) => quantity > 0)
        .map(([tierId, quantity]) => ({ tierId, quantity })),
    [quantities],
  );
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

  const reset = () => {
    setQuantities({});
    setDiscount(null);
    setCustomPrice(null);
  };

  const refresh = () => {
    void utils.door.summary.invalidate({ eventId });
    void utils.door.sellableTiers.invalidate({ eventId });
    void utils.door.doorList.invalidate();
    void utils.door.orderTickets.invalidate();
    void utils.door.recentScans.invalidate();
  };

  const finish = (sold: {
    heading: string;
    detail: string;
    receiptId?: string;
  }) => {
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    reset();
    refresh();
    setDone(sold);
  };

  const sell = api.door.sellAtDoor.useMutation({
    onError: () =>
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error),
  });

  /**
   * Checklist 5.3: pressing Tap to Pay when it is not yet enabled must lead to
   * acceptance, not to a dead end. An admin gets Apple's sheet directly; anybody
   * else is sent to the hub, which tells them to find one (3.8.1).
   */
  const startSetUp = useCallback(() => {
    const state = tapToPay.state;
    if (state.status === "needs-setup" && state.canAccept) {
      void tapToPay.acceptTerms().catch(() => undefined);
      return;
    }
    router.push("/(door)/tap-to-pay");
  }, [tapToPay, router]);

  const backToScan = useCallback(() => {
    setDone(null);
    router.replace({ pathname: "/(door)/[eventId]/scan", params: { eventId } });
  }, [router, eventId]);

  const add = (tierId: string, by: 1 | -1) => {
    const tier = tierById.get(tierId);
    if (!tier) return;
    const current = quantities[tierId] ?? 0;
    const next = Math.max(
      0,
      Math.min(Math.min(tier.remaining, 20), current + by),
    );
    if (next === current) {
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
      return;
    }
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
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
  const record = (paymentMethod: "CASH" | "TERMINAL", how: string) =>
    sell.mutate(
      {
        eventId,
        lines,
        paymentMethod,
        admitNow: true,
        deviceLabel: labelArg(deviceLabel),
        discount: appliedDiscount,
      },
      {
        onSuccess: (result) =>
          finish({
            heading: "Sold · In",
            detail: [
              plural(result.ticketCount, "ticket"),
              formatDollars(totalCents),
              how,
              `Order ${result.orderNumber}`,
            ].join(" · "),
          }),
      },
    );

  const charge = () => {
    if (ticketCount === 0) return;
    // Nothing to pay: a manager's free sale, recorded with its reason.
    if (totalCents === 0) return record("CASH", "Free");
    if (method === "TAP_TO_PAY") {
      if (tapToPay.isReady) setTapping(true);
      else startSetUp();
      return;
    }
    record(method, method === "CASH" ? "Cash" : "Eftpos");
  };

  const chargeLabel =
    ticketCount === 0
      ? "Tap a ticket to start"
      : totalCents === 0
        ? `Issue ${ticketCount === 1 ? "free ticket" : `${ticketCount} free tickets`}`
        : method === "TAP_TO_PAY"
          ? tapToPay.isReady
            ? `Charge ${formatDollars(totalCents)} with Tap to Pay on iPhone`
            : tapToPay.state.status === "needs-setup"
              ? "Set up Tap to Pay on iPhone"
              : "Tap to Pay on iPhone: see status"
          : `Took ${formatDollars(totalCents)} ${method === "CASH" ? "cash" : "eftpos"}`;

  const quickActive = (adjustment: DoorAdjustment) =>
    discount != null &&
    JSON.stringify(discount.adjustment) === JSON.stringify(adjustment);
  const customActive =
    discount != null &&
    !QUICK.some((quick) => quickActive(quick.adjustment)) &&
    !quickActive(FREE);

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      {/* Starts under the header and scrolls up behind its glass, rather than
          being cut off at a line below it. */}
      <ScrollView
        scrollIndicatorInsets={{ top: headerSpace }}
        contentContainerStyle={{
          paddingTop: headerSpace,
          paddingHorizontal: space.lg,
          paddingBottom: space.xl,
          gap: space.md,
        }}
      >
        {/* Comping is a separate mode rather than a payment method, because it
            is a different act: nothing is drawn from a tier, a level is picked
            directly, and the ticket goes out in somebody's name. */}
        {isManager ? (
          <Chips
            options={[
              { value: "SELL", label: "Sell" },
              { value: "COMP", label: "Comp" },
            ]}
            value={mode}
            onChange={setMode}
          />
        ) : null}

        {mode === "COMP" ? (
          <CompForm
            eventId={eventId}
            deviceLabel={deviceLabel || undefined}
            onIssued={(ticketNumber) =>
              finish({
                heading: "Comped · In",
                detail: `Ticket ${ticketNumber}`,
              })
            }
          />
        ) : tiers.isPending ? (
          <Loading />
        ) : available.length === 0 ? (
          doorTiers.length > 0 ? (
            <Notice
              title="Door allocation sold out"
              detail="Every ticket held back for the door has gone."
            />
          ) : (
            <Notice title="Nothing left to sell" detail="Every tier is out." />
          )
        ) : (
          <>
            {doorTiers.length > 0 ? (
              <View style={styles.allocation}>
                <Pill tone={doorLeft > 0 ? "accent" : "warn"}>
                  Door allocation
                </Pill>
                <Caption>{`${plural(doorLeft, "ticket")} left`}</Caption>
              </View>
            ) : null}
            <View style={styles.tiles}>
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
                      tier.priceCents === 0
                        ? "Free"
                        : formatDollars(tier.priceCents)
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
              {/* Its own sale: one ticket at any price, higher than the
                  ticket's as well as lower. Only offered where there is a
                  single ticket to issue it as. */}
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
            </View>
          </>
        )}
      </ScrollView>

      {/*
        Pinned, not scrolled. Checklist 5.2 requires the Tap to Pay button to be
        reachable "without requiring scrolling", which cannot be promised from
        inside a list whose length is set by however many tiers an event has.
      */}
      {mode === "SELL" && available.length > 0 ? (
        <View
          style={[styles.footer, { paddingBottom: insets.bottom + space.sm }]}
        >
          {/* Out to the screen's edges, so a long "Set to $15 · Industry"
              scrolls off the side instead of being cut off at the padding.
              Hidden for a Custom amount, whose price is already what was
              asked for. */}
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            style={[
              { marginHorizontal: -space.lg },
              custom ? { display: "none" } : null,
            ]}
            contentContainerStyle={{ gap: 6, paddingHorizontal: space.lg }}
          >
            {QUICK.map((quick) => (
              <Chip
                key={quick.label}
                label={quick.label}
                tone="accent"
                selected={quickActive(quick.adjustment)}
                onPress={() =>
                  setDiscount(
                    quickActive(quick.adjustment)
                      ? null
                      : {
                          adjustment: quick.adjustment,
                          reason: doorAdjustmentLabel(quick.adjustment),
                        },
                  )
                }
              />
            ))}
            {isManager ? (
              <Chip
                label="Free"
                tone="accent"
                selected={quickActive(FREE)}
                onPress={() =>
                  setDiscount(
                    quickActive(FREE)
                      ? null
                      : { adjustment: FREE, reason: "Free" },
                  )
                }
              />
            ) : null}
            <Chip
              label={
                customActive && discount
                  ? `${doorAdjustmentLabel(discount.adjustment)} · ${discount.reason}`
                  : "Other…"
              }
              tone="accent"
              selected={customActive}
              onPress={() => setEditingDiscount(true)}
            />
          </ScrollView>

          <View style={styles.total}>
            <Text style={styles.count}>
              {ticketCount === 0
                ? "Nothing yet"
                : plural(ticketCount, "ticket")}
            </Text>
            <View style={styles.amounts}>
              {offCents > 0 ? (
                <Text style={styles.was}>{formatDollars(subtotalCents)}</Text>
              ) : null}
              <Text style={styles.totalValue}>{formatDollars(totalCents)}</Text>
            </View>
          </View>

          {totalCents > 0 || ticketCount === 0 ? (
            <View style={{ gap: space.sm }}>
              <MethodRow
                label="Tap to Pay on iPhone"
                icon={
                  <TapToPayMark
                    size={20}
                    color={
                      method === "TAP_TO_PAY" ? colors.accentInk : colors.text
                    }
                  />
                }
                hint={
                  tapToPay.isReady
                    ? "Card, Apple Pay or Google Pay"
                    : "Tap to set it up on this iPhone"
                }
                selected={method === "TAP_TO_PAY"}
                onPress={() => setMethod("TAP_TO_PAY")}
              />
              <View style={styles.methodPair}>
                <MethodRow
                  label="Cash"
                  selected={method === "CASH"}
                  onPress={() => setMethod("CASH")}
                />
                <MethodRow
                  label="Eftpos"
                  selected={method === "TERMINAL"}
                  onPress={() => setMethod("TERMINAL")}
                />
              </View>
            </View>
          ) : null}

          {sell.isError ? (
            <Caption style={{ color: colors.deny }}>
              {sell.error.message}
            </Caption>
          ) : null}

          <Button
            size="lg"
            disabled={ticketCount === 0}
            loading={sell.isPending}
            onPress={charge}
          >
            {chargeLabel}
          </Button>
        </View>
      ) : null}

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

      {tapping ? (
        <TapToPaySheet
          eventId={eventId}
          deviceLabel={deviceLabel || undefined}
          lines={lines}
          discount={appliedDiscount}
          totalCents={totalCents}
          onClose={() => setTapping(false)}
          onSold={(orderNumber, receiptId) => {
            setTapping(false);
            // The payment sheet slides away first; iOS will not present the
            // answer over a screen that is still leaving.
            const sold = {
              heading: "Sold · In",
              detail: [
                plural(ticketCount, "ticket"),
                formatDollars(totalCents),
                "Tap to Pay on iPhone",
                `Order ${orderNumber}`,
              ].join(" · "),
              receiptId,
            };
            setTimeout(() => finish(sold), SHEET_SETTLE_MS);
          }}
        />
      ) : null}

      {done ? (
        <SaleDone
          heading={done.heading}
          detail={done.detail}
          receiptId={done.receiptId}
          onNext={backToScan}
        />
      ) : null}
    </View>
  );
}

/**
 * The payment method, remembered between sales and between nights: most
 * doors take one way all night, so it should already be picked.
 */
const METHOD_KEY = "atmos.door.paymentMethod";

function usePaymentMethod(): [PaymentMethod, (next: PaymentMethod) => void] {
  const [method, setMethod] = useState<PaymentMethod>("TAP_TO_PAY");

  useEffect(() => {
    void SecureStore.getItemAsync(METHOD_KEY)
      .then((stored) => {
        if (
          stored === "CASH" ||
          stored === "TERMINAL" ||
          stored === "TAP_TO_PAY"
        ) {
          setMethod(stored);
        }
      })
      .catch(() => undefined);
  }, []);

  return [
    method,
    (next) => {
      setMethod(next);
      void SecureStore.setItemAsync(METHOD_KEY, next).catch(() => undefined);
    },
  ];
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
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${name}, ${price}${badge ? `, ${badge} picked` : ""}`}
      onPress={onPress}
      style={({ pressed }) => [
        styles.tile,
        selected && styles.tileSelected,
        dashed && styles.tileDashed,
        pressed && { opacity: 0.75 },
      ]}
    >
      <Text numberOfLines={2} style={styles.tileName}>
        {name}
      </Text>
      <View>
        <Text style={[styles.tilePrice, dashed && { color: colors.textFaint }]}>
          {price}
        </Text>
        <Text numberOfLines={1} style={styles.tileMeta}>
          {meta}
        </Text>
      </View>
      {badge ? (
        <View style={styles.badge}>
          <Text style={styles.badgeLabel}>{badge}</Text>
        </View>
      ) : null}
      {onRemove ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`One fewer ${name}`}
          onPress={onRemove}
          hitSlop={8}
          style={styles.remove}
        >
          <Minus color={colors.text} size={16} strokeWidth={3} />
        </Pressable>
      ) : null}
    </Pressable>
  );
}

/**
 * One payment option.
 *
 * Tap to Pay on iPhone gets a full-width row because its full name has to fit:
 * Apple's marketing guidelines do not allow it abbreviated to "Tap".
 */
function MethodRow({
  label,
  hint,
  icon,
  selected,
  onPress,
}: {
  label: string;
  hint?: string;
  icon?: ReactNode;
  selected: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityState={{ selected }}
      onPress={() => {
        void Haptics.selectionAsync();
        onPress();
      }}
      style={[styles.method, selected && styles.methodSelected]}
    >
      {icon ? <View style={{ width: 22 }}>{icon}</View> : null}
      <View style={{ flexShrink: 1 }}>
        <Text
          style={[
            styles.methodLabel,
            keepIPhoneCase(label),
            selected && { color: colors.accentInk },
          ]}
        >
          {label}
        </Text>
        {hint ? (
          <Text
            style={[styles.methodHint, selected && { color: colors.accentInk }]}
          >
            {hint}
          </Text>
        ) : null}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  allocation: { flexDirection: "row", alignItems: "center", gap: space.sm },
  tiles: { flexDirection: "row", flexWrap: "wrap", gap: space.sm },
  tile: {
    width: "48.5%",
    flexGrow: 1,
    minHeight: 104,
    padding: space.md,
    justifyContent: "space-between",
    gap: space.sm,
    borderRadius: radius.lg,
    borderWidth: 2,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  tileSelected: { borderColor: colors.text },
  tileDashed: { borderStyle: "dashed", borderColor: colors.borderStrong },
  tileName: {
    ...type.body,
    fontFamily: fonts.bodyStrong,
    color: colors.text,
    paddingRight: 30,
  },
  tilePrice: {
    ...type.display,
    fontSize: 22,
    lineHeight: 24,
    color: colors.text,
  },
  tileMeta: { ...type.caption, fontSize: 12, color: colors.textFaint },
  badge: {
    position: "absolute",
    top: space.sm,
    right: space.sm,
    minWidth: 28,
    height: 28,
    paddingHorizontal: 8,
    borderRadius: radius.pill,
    backgroundColor: colors.text,
    alignItems: "center",
    justifyContent: "center",
  },
  badgeLabel: {
    ...type.display,
    fontSize: 14,
    lineHeight: 16,
    color: colors.accentInk,
  },
  remove: {
    position: "absolute",
    bottom: space.sm,
    right: space.sm,
    width: 34,
    height: 34,
    borderRadius: radius.pill,
    borderWidth: 2,
    borderColor: colors.borderStrong,
    alignItems: "center",
    justifyContent: "center",
  },
  footer: {
    paddingHorizontal: space.lg,
    paddingTop: space.md,
    gap: space.sm,
    backgroundColor: colors.bg,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  total: {
    flexDirection: "row",
    alignItems: "baseline",
    justifyContent: "space-between",
    paddingVertical: space.xs,
  },
  count: { ...type.label, color: colors.textSoft },
  amounts: { flexDirection: "row", alignItems: "baseline", gap: space.sm },
  was: {
    ...type.caption,
    color: colors.textFaint,
    textDecorationLine: "line-through",
  },
  totalValue: {
    ...type.display,
    fontSize: 26,
    lineHeight: 28,
    color: colors.text,
    fontVariant: ["tabular-nums"],
  },
  methodPair: { flexDirection: "row", gap: space.sm },
  method: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: space.md,
    minHeight: 50,
    paddingHorizontal: space.md,
    paddingVertical: 6,
    borderRadius: radius.pill,
    borderWidth: 2,
    borderColor: colors.border,
  },
  methodSelected: { backgroundColor: colors.text, borderColor: colors.text },
  methodLabel: { ...type.label, fontSize: 12, color: colors.text },
  methodHint: { ...type.caption, fontSize: 11, color: colors.textFaint },
});
