import { useState } from "react";
import { Modal, Pressable, StyleSheet, Text, View } from "react-native";
import * as Haptics from "expo-haptics";
import { Delete } from "lucide-react-native";

import {
  DOOR_DISCOUNT_REASONS,
  doorSaleTotalCents,
  formatDollars,
  type DoorAdjustment,
  type DoorDiscount,
} from "~/lib/ticketing/door-discount";
import { colors, fonts, radius, space, type } from "@/lib/theme";
import { Button, Caption } from "@/components/ui";
import { Chips } from "@/components/door/chips";

type Kind = DoorAdjustment["kind"];

const KINDS = [
  { value: "percent", label: "% off" },
  { value: "amount", label: "$ off" },
  { value: "price", label: "Set total" },
] as const satisfies readonly { value: Kind; label: string }[];

const KEYS = ["1", "2", "3", "4", "5", "6", "7", "8", "9", ".", "0", "del"];

/**
 * A keypad for any discount, or for the Custom amount tile.
 *
 * As a discount it takes three ways of saying the same thing, because the
 * door says all three: "ten percent off", "five dollars off", "just charge
 * them fifteen". With `custom` it is one ticket at whatever is typed, above
 * the ticket price as readily as below it. Either way the total is shown live,
 * from the same function the server charges by, and a reason is one tap and
 * goes on the order.
 */
export function DiscountSheet({
  subtotalCents,
  initial,
  allowFree,
  custom = false,
  onApply,
  onClose,
}: {
  subtotalCents: number;
  initial: DoorDiscount | null;
  /** Managers only: a total of nothing. */
  allowFree: boolean;
  /** The Custom amount keypad rather than a discount. */
  custom?: boolean;
  onApply: (discount: DoorDiscount | null) => void;
  onClose: () => void;
}) {
  const [kind, setKind] = useState<Kind>(
    custom ? "custom" : (initial?.adjustment.kind ?? "price"),
  );
  const [digits, setDigits] = useState(() => initialDigits(initial));
  const [reason, setReason] = useState<string | null>(initial?.reason ?? null);

  const adjustment = toAdjustment(kind, digits);
  const total = doorSaleTotalCents(subtotalCents, adjustment);
  const tooFree =
    adjustment != null &&
    total === 0 &&
    (custom || subtotalCents > 0) &&
    !allowFree;
  // A discounted total above the price is not a discount. Charging more is
  // the Custom amount tile's job, so say so rather than quietly clamping.
  const overPrice =
    adjustment?.kind === "price" && adjustment.cents > subtotalCents;
  const problem = tooFree
    ? "Only a manager can make it free"
    : overPrice
      ? `More than ${formatDollars(subtotalCents)}. Use Custom amount to charge more`
      : null;
  const ready =
    adjustment != null && problem == null && (custom || total < subtotalCents);
  const shown = kind === "percent" ? `${digits || "0"}%` : `$${digits || "0"}`;

  const press = (key: string) => {
    void Haptics.selectionAsync();
    setDigits((current) => {
      if (key === "del") return current.slice(0, -1);
      if (key === "." && (kind === "percent" || current.includes(".")))
        return current;
      const [, decimals] = current.split(".");
      if (decimals !== undefined && decimals.length >= 2) return current;
      const next = current === "0" && key !== "." ? key : current + key;
      return next.length > 7 ? current : next;
    });
  };

  return (
    <Modal
      visible
      animationType="slide"
      presentationStyle="formSheet"
      onRequestClose={onClose}
    >
      <View style={styles.sheet}>
        <View style={styles.top}>
          <Pressable onPress={onClose} hitSlop={10}>
            <Text style={styles.link}>Cancel</Text>
          </Pressable>
          {initial ? (
            <Pressable
              onPress={() => {
                onApply(null);
                onClose();
              }}
              hitSlop={10}
            >
              <Text style={styles.link}>
                {custom ? "Clear" : "Remove discount"}
              </Text>
            </Pressable>
          ) : null}
        </View>

        {custom ? (
          <Text style={styles.title}>Custom amount</Text>
        ) : (
          <Chips
            options={KINDS}
            value={kind}
            onChange={(next) => {
              setKind(next);
              setDigits("");
            }}
          />
        )}

        <View style={styles.amount}>
          {/* Sized by length rather than `adjustsFontSizeToFit`, which on iOS
              shrank the stretched face to a few points for no reason. */}
          <Text
            style={[
              styles.value,
              {
                fontSize: amountSize(shown),
                lineHeight: amountSize(shown) + 4,
              },
            ]}
            numberOfLines={1}
          >
            {shown}
          </Text>
          {problem ? (
            <Caption style={[styles.result, { color: colors.deny }]}>
              {problem}
            </Caption>
          ) : custom ? (
            <Caption style={styles.result}>One ticket at this price</Caption>
          ) : (
            <Caption style={styles.result}>
              {`${formatDollars(subtotalCents)} → `}
              <Text style={{ color: colors.text }}>{formatDollars(total)}</Text>
            </Caption>
          )}
        </View>

        <Chips
          options={DOOR_DISCOUNT_REASONS.map((value) => ({
            value,
            label: value,
          }))}
          value={reason as (typeof DOOR_DISCOUNT_REASONS)[number] | null}
          onChange={setReason}
          bleed={space.lg}
        />

        <View style={styles.keys}>
          {KEYS.map((key) => (
            <Pressable
              key={key}
              accessibilityLabel={key === "del" ? "Delete" : key}
              onPress={() => press(key)}
              style={({ pressed }) => [styles.key, pressed && styles.keyDown]}
            >
              {key === "del" ? (
                <Delete color={colors.text} size={22} strokeWidth={2.25} />
              ) : (
                <Text style={styles.keyLabel}>{key}</Text>
              )}
            </Pressable>
          ))}
        </View>

        <Button
          size="lg"
          disabled={!ready}
          onPress={() => {
            if (!adjustment) return;
            onApply({ adjustment, reason: reason ?? "Other" });
            onClose();
          }}
        >
          {`Charge ${formatDollars(total)}`}
        </Button>
      </View>
    </Modal>
  );
}

/** The keypad's text as an adjustment, or null while it means nothing yet. */
function toAdjustment(kind: Kind, digits: string): DoorAdjustment | null {
  if (!digits) return null;
  const number = Number(digits);
  if (!Number.isFinite(number)) return null;
  switch (kind) {
    case "percent":
      return number > 0
        ? { kind, basisPoints: Math.min(10_000, Math.round(number * 100)) }
        : null;
    case "amount":
      return number > 0 ? { kind, cents: Math.round(number * 100) } : null;
    case "price":
    case "custom":
      return { kind, cents: Math.round(number * 100) };
  }
}

function initialDigits(initial: DoorDiscount | null): string {
  if (!initial) return "";
  const { adjustment } = initial;
  return adjustment.kind === "percent"
    ? String(adjustment.basisPoints / 100)
    : String(adjustment.cents / 100);
}

/**
 * The typed amount's size: big while it is short, smaller as it grows, so
 * "$1000.50" still fits across a phone in the stretched display face.
 */
function amountSize(text: string): number {
  if (text.length <= 5) return 56;
  if (text.length <= 7) return 46;
  return 38;
}

const styles = StyleSheet.create({
  title: { ...type.display, fontSize: 17, color: colors.text },
  sheet: {
    flex: 1,
    backgroundColor: colors.surface,
    padding: space.lg,
    gap: space.md,
  },
  top: { flexDirection: "row", justifyContent: "space-between" },
  link: { ...type.label, color: colors.textSoft },
  amount: { alignItems: "center", paddingVertical: space.sm },
  // Size set per render by `amountSize`.
  value: {
    ...type.display,
    alignSelf: "stretch",
    textAlign: "center",
    color: colors.text,
    fontVariant: ["tabular-nums"],
  },
  result: { marginTop: space.xs, textAlign: "center" },
  keys: { flexDirection: "row", flexWrap: "wrap", gap: space.sm },
  key: {
    width: "31.5%",
    flexGrow: 1,
    height: 54,
    borderRadius: radius.md,
    backgroundColor: colors.surfaceRaised,
    alignItems: "center",
    justifyContent: "center",
  },
  keyDown: { backgroundColor: "rgba(255,255,255,0.18)" },
  keyLabel: {
    fontFamily: fonts.bodyStrong,
    fontSize: 24,
    color: colors.text,
    fontVariant: ["tabular-nums"],
  },
});
