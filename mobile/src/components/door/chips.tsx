import { Pressable, ScrollView, StyleSheet, Text } from "react-native";
import * as Haptics from "expo-haptics";

import { colors, radius, type } from "@/lib/theme";

/**
 * A row of filter or choice pills, the door header's tab shape: soft grey at
 * rest, solid white when picked. Scrolls sideways rather than wrapping, so a
 * long row never pushes the list under it down.
 *
 * `bleed` is the side padding of the column it sits in: the row then scrolls
 * out to the screen's edges instead of cutting its pills off at the padding,
 * and still starts lined up with everything else.
 */
export function Chips<Value extends string>({
  options,
  value,
  onChange,
  bleed = 0,
}: {
  options: readonly { value: Value; label: string }[];
  value: Value | null;
  onChange: (value: Value) => void;
  bleed?: number;
}) {
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      keyboardShouldPersistTaps="handled"
      style={bleed ? { marginHorizontal: -bleed } : undefined}
      contentContainerStyle={[styles.row, { paddingHorizontal: bleed }]}
    >
      {options.map((option) => (
        <Chip
          key={option.value}
          label={option.label}
          selected={option.value === value}
          onPress={() => onChange(option.value)}
        />
      ))}
    </ScrollView>
  );
}

/** One pill. `tone="accent"` outlines it in lime, for a discount that is on. */
export function Chip({
  label,
  selected,
  tone,
  onPress,
}: {
  label: string;
  selected: boolean;
  tone?: "accent";
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected }}
      onPress={() => {
        void Haptics.selectionAsync();
        onPress();
      }}
      hitSlop={{ top: 6, bottom: 6 }}
      style={({ pressed }) => [
        styles.chip,
        selected &&
          (tone === "accent" ? styles.chipAccent : styles.chipSelected),
        pressed && { opacity: 0.7 },
      ]}
    >
      <Text
        style={[
          styles.label,
          selected && {
            color: tone === "accent" ? colors.accent : colors.accentInk,
          },
        ]}
      >
        {label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { gap: 6 },
  chip: {
    height: 34,
    paddingHorizontal: 14,
    borderRadius: radius.pill,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(255,255,255,0.10)",
    borderWidth: 1,
    borderColor: "transparent",
  },
  chipSelected: { backgroundColor: colors.text },
  chipAccent: {
    backgroundColor: "rgba(198,255,51,0.12)",
    borderColor: colors.accent,
  },
  label: { ...type.label, fontSize: 10, color: colors.textSoft },
});
