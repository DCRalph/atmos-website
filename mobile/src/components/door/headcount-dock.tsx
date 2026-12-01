import { Pressable, StyleSheet, Text, View } from "react-native";
import { Minus, Plus } from "lucide-react-native";

import { colors, radius, type } from "@/lib/theme";
import { useDoorSummary, useHeadcountTap } from "@/lib/door";
import { Glass } from "@/components/glass";

/**
 * How many people are inside, with a clicker for the ones no scan sees.
 *
 * The number is the whole room: admitted tickets, guests ticked in and the
 * clicker's presses, shared by every door phone. Plus is somebody walking in
 * without a scan (a smoker coming back on a stamp, a band member); minus is
 * somebody leaving. The buttons are wide and far apart so a thumb on a busy
 * line can work them without looking.
 */
export function HeadcountDock({ eventId }: { eventId: string }) {
  const summary = useDoorSummary(eventId);
  const tap = useHeadcountTap(eventId);
  const inside = summary.data?.inside ?? 0;
  const out = summary.data?.tappedOut ?? 0;

  return (
    <Glass dark style={styles.dock}>
      <Press
        label="Someone left"
        tone="out"
        disabled={inside === 0}
        onPress={() => tap(-1)}
      />
      <View style={styles.middle} accessibilityRole="text">
        <Text style={styles.count}>{inside}</Text>
        <Text style={styles.caption}>
          Inside{out > 0 ? ` · ${out} out` : ""}
        </Text>
      </View>
      <Press label="Someone came in" tone="in" onPress={() => tap(1)} />
    </Glass>
  );
}

function Press({
  label,
  tone,
  disabled,
  onPress,
}: {
  label: string;
  tone: "in" | "out";
  disabled?: boolean;
  onPress: () => void;
}) {
  const color = tone === "in" ? colors.in : colors.left;
  const Icon = tone === "in" ? Plus : Minus;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      disabled={disabled}
      onPress={onPress}
      hitSlop={6}
      style={({ pressed }) => [
        styles.press,
        {
          backgroundColor: tone === "in" ? colors.inDim : colors.leftDim,
          borderColor: color,
        },
        pressed && { opacity: 0.6 },
        disabled && { opacity: 0.35 },
      ]}
    >
      <Icon color={color} size={22} strokeWidth={2.75} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  dock: {
    flexDirection: "row",
    alignItems: "center",
    padding: 5,
    borderRadius: radius.pill,
  },
  press: {
    width: 64,
    height: 48,
    borderRadius: radius.pill,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  middle: { flex: 1, alignItems: "center" },
  count: {
    ...type.display,
    fontSize: 24,
    lineHeight: 26,
    color: colors.text,
    fontVariant: ["tabular-nums"],
  },
  caption: { ...type.label, fontSize: 9, color: colors.textFaint, marginTop: 2 },
});
