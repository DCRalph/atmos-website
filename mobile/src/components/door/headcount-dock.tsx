import { Pressable, StyleSheet, Text, View } from "react-native";
import { Minus } from "lucide-react-native";

import { colors, radius, type } from "@/lib/theme";
import { useDoorSummary, useHeadcountTap } from "@/lib/door";
import { Glass } from "@/components/glass";

/**
 * How many people are inside, with a button for somebody leaving.
 *
 * The number is the whole room: admitted tickets and guests ticked in, less
 * the presses of minus, shared by every door phone. Arrivals only count
 * through a scan or the guest list, so there is no plus: a count nobody can
 * inflate with a stray tap. The button is wide so a thumb on a busy line can
 * find it without looking.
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
        disabled={inside === 0}
        onPress={() => tap(-1)}
      />
      <View style={styles.middle} accessibilityRole="text">
        <Text style={styles.count}>{inside}</Text>
        <Text style={styles.caption}>
          Inside{out > 0 ? ` · ${out} out` : ""}
        </Text>
      </View>
      {/* Keeps the count centred where the plus used to be. */}
      <View style={styles.spacer} />
    </Glass>
  );
}

function Press({
  label,
  disabled,
  onPress,
}: {
  label: string;
  disabled?: boolean;
  onPress: () => void;
}) {
  const color = colors.left;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      disabled={disabled}
      onPress={onPress}
      hitSlop={6}
      style={({ pressed }) => [
        styles.press,
        { backgroundColor: colors.leftDim, borderColor: color },
        pressed && { opacity: 0.6 },
        disabled && { opacity: 0.35 },
      ]}
    >
      <Minus color={color} size={22} strokeWidth={2.75} />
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
  spacer: { width: 64 },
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
