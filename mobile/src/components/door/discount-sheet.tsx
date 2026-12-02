import { useState } from "react";
import { Modal, Pressable, StyleSheet, Text, View } from "react-native";
import * as Haptics from "expo-haptics";
import { Delete } from "lucide-react-native";

import {
  DOOR_DISCOUNT_REASONS,
  doorDiscountCents,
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
 * A keypad for any discount or a custom price.
 *
 * Three ways to say the same thing, because the door says all three: "ten
 * percent off", "five dollars off", "just charge them fifteen". The total it
 * comes to is shown live, from the same function the server charges by. A
 * reason is one tap and goes on the order.
 */
export function DiscountSheet({
  subtotalCents,
  initial,
  allowFree,
  onApply,
  onClose,
}: {
  subtotalCents: number;
  initial: DoorDiscount | null;
  /** Managers only: a total of nothing. */
  allowFree: boolean;
  onApply: (discount: DoorDiscount | null) => void;
  onClose: () => void;
}) {
  const [kind, setKind] = useState<Kind>(initial?.adjustment.kind ?? "price");
  const [digits, setDigits] = useState(() => initialDigits(initial));
  const [reason, setReason] = useState<string | null>(initial?.reason ?? null);

  const adjustment = toAdjustment(kind, digits);
  const off = adjustment ? doorDiscountCents(subtotalCents, adjustment) : 0;
  const total = subtotalCents - off;
  const tooFree = total === 0 && subtotalCents > 0 && !allowFree;
  // A total above the price is not a discount. Charging more is the Custom
  // amount tile's job, so say so rather than quietly clamping to the price.
  const overPrice =
    adjustment?.kind === "price" && adjustment.cents > subtotalCents;
  const problem = tooFree
    ? "Only a manager can make it free"
    : overPrice
      ? `More than ${formatDollars(subtotalCents)}. Use Custom amount to charge more`
      : null;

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
              <Text style={styles.link}>Remove discount</Text>
            </Pressable>
          ) : null}
        </View>

        <Chips
          options={KINDS}
          value={kind}
          onChange={(next) => {
            setKind(next);
            setDigits("");
          }}
        />

        <View style={styles.amount}>
          <Text style={styles.value} numberOfLines={1} adjustsFontSizeToFit>
            {kind === "percent"
              ? `${digits || "0"}%`
              : `$${digits || "0"}`}
          </Text>
          {problem ? (
            <Caption style={[styles.result, { color: colors.deny }]}>
              {problem}
            </Caption>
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
          disabled={!adjustment || off === 0 || problem != null}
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

const styles = StyleSheet.create({
  sheet: {
    flex: 1,
    backgroundColor: colors.surface,
    padding: space.lg,
    gap: space.md,
  },
  top: { flexDirection: "row", justifyContent: "space-between" },
  link: { ...type.label, color: colors.textSoft },
  amount: { alignItems: "center", paddingVertical: space.sm },
  // Stretched, or `adjustsFontSizeToFit` measures against the text's own
  // width and shrinks it off-centre.
  value: {
    ...type.display,
    alignSelf: "stretch",
    textAlign: "center",
    fontSize: 52,
    lineHeight: 56,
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
