import { useEffect, useState } from "react";
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { colors, radius, space, type } from "@/lib/theme";
import { DoorReceiptPrompt } from "@/components/door/receipt-prompt";

/** How long the answer stays up before the door goes back to scanning. */
const SECONDS = 3;

/**
 * Sold and in, full screen in the door's green.
 *
 * The same shape as a scan's answer, because it is the same moment: somebody
 * is walking in. It goes back to the scanner by itself after a few seconds, so
 * a sale never leaves the phone parked on a screen the next person in the
 * queue has to wait for somebody to clear. Opening the receipt stops the clock
 * (checklist 5.10: a card sale must be able to offer one).
 */
export function SaleDone({
  heading,
  detail,
  receiptId,
  onNext,
}: {
  heading: string;
  detail: string;
  receiptId?: string;
  onNext: () => void;
}) {
  const insets = useSafeAreaInsets();
  const [left, setLeft] = useState(SECONDS);
  const [receipt, setReceipt] = useState(false);

  useEffect(() => {
    if (receipt) return;
    if (left === 0) {
      onNext();
      return;
    }
    const timer = setTimeout(() => setLeft(left - 1), 1000);
    return () => clearTimeout(timer);
  }, [left, receipt, onNext]);

  return (
    <Modal visible animationType="fade" transparent={false}>
      <View
        style={[
          styles.screen,
          { paddingTop: insets.top + space.xl, paddingBottom: insets.bottom + space.lg },
        ]}
      >
        <ScrollView contentContainerStyle={styles.body}>
          <Text style={styles.heading} numberOfLines={1} adjustsFontSizeToFit>
            {heading}
          </Text>
          <Text style={styles.detail}>{detail}</Text>
          {receipt && receiptId ? (
            <View style={styles.receipt}>
              <DoorReceiptPrompt receiptId={receiptId} />
            </View>
          ) : null}
        </ScrollView>

        <View style={styles.actions}>
          {receiptId && !receipt ? (
            <Pressable
              onPress={() => setReceipt(true)}
              style={[styles.button, styles.outline]}
            >
              <Text style={[styles.label, { color: colors.accentInk }]}>
                Receipt
              </Text>
            </Pressable>
          ) : null}
          <Pressable onPress={onNext} style={[styles.button, styles.solid]}>
            <Text style={[styles.label, { color: colors.text }]}>Next</Text>
          </Pressable>
        </View>
        {receipt ? null : (
          <Text style={styles.countdown}>{`Back to scan in ${left}`}</Text>
        )}
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.in,
    paddingHorizontal: space.lg,
  },
  body: { flexGrow: 1, justifyContent: "center", gap: space.md },
  heading: {
    ...type.heading,
    fontSize: 44,
    lineHeight: 46,
    color: colors.accentInk,
    textAlign: "center",
  },
  detail: {
    ...type.label,
    fontSize: 12,
    lineHeight: 18,
    color: colors.accentInk,
    textAlign: "center",
  },
  receipt: {
    marginTop: space.lg,
    padding: space.lg,
    borderRadius: radius.lg,
    backgroundColor: colors.bg,
  },
  actions: { flexDirection: "row", gap: space.sm },
  button: {
    flex: 1,
    height: 56,
    borderRadius: radius.pill,
    alignItems: "center",
    justifyContent: "center",
  },
  outline: { borderWidth: 2, borderColor: "rgba(0,0,0,0.35)" },
  solid: { backgroundColor: colors.bg },
  label: { ...type.label, fontSize: 13 },
  countdown: {
    ...type.label,
    fontSize: 10,
    color: "rgba(0,0,0,0.6)",
    textAlign: "center",
    marginTop: space.md,
  },
});
