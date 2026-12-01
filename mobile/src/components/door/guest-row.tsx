import { Pressable, StyleSheet, Text, View } from "react-native";
import { Check, Minus, Plus } from "lucide-react-native";

import { colors, fonts, radius, space, type } from "@/lib/theme";
import { guestDone, type DoorGuest } from "@/lib/door";

/** Up to this many plus-ones get a circle each; past it, a stepper. */
const CIRCLES = 4;

/**
 * One name on the guest list.
 *
 * The big circle is the guest; each small circle is one of their plus-ones,
 * so "Ana and one friend now, the other later" is two taps and the list shows
 * exactly who is still to come. Tapping a filled circle takes it back, for the
 * wrong-row tap that always happens on a busy night. Status is never colour
 * alone: a ticked guest also gets a check mark and dimmed, struck-out name.
 */
export function GuestRow({
  guest,
  onArrived,
  onPlusOnesIn,
  onLongPress,
}: {
  guest: DoorGuest;
  onArrived: (arrived: boolean) => void;
  onPlusOnesIn: (count: number) => void;
  /** Edit or remove, kept off the plain tap so it cannot happen by accident. */
  onLongPress?: () => void;
}) {
  const arrived = guest.arrivedAt != null;
  const done = guestDone(guest);

  return (
    <View style={styles.row}>
      <Pressable
        accessibilityRole="checkbox"
        accessibilityLabel={`${guest.name} ${arrived ? "is in" : "not in yet"}`}
        accessibilityState={{ checked: arrived }}
        onPress={() => onArrived(!arrived)}
        hitSlop={8}
        style={[styles.tick, arrived && styles.tickOn]}
      >
        {arrived ? (
          <Check color={colors.accentInk} size={18} strokeWidth={3} />
        ) : null}
      </Pressable>

      <Pressable
        onPress={() => onArrived(!arrived)}
        onLongPress={onLongPress}
        style={styles.main}
      >
        <Text numberOfLines={1} style={[styles.name, done && styles.nameDone]}>
          {guest.name}
        </Text>
        <Text numberOfLines={1} style={styles.sub}>
          {[
            guest.note,
            guest.plusOnes > 0
              ? `+${guest.plusOnes}${guest.plusOnesIn > 0 ? ` · ${guest.plusOnesIn} in` : ""}`
              : null,
          ]
            .filter(Boolean)
            .join(" · ") || (arrived ? "In" : "Guest")}
        </Text>
      </Pressable>

      {guest.plusOnes === 0 ? null : guest.plusOnes <= CIRCLES ? (
        <View style={styles.plus}>
          {Array.from({ length: guest.plusOnes }, (_, index) => {
            const number = index + 1;
            const on = number <= guest.plusOnesIn;
            return (
              <Pressable
                key={number}
                accessibilityRole="checkbox"
                accessibilityLabel={`Plus ${number}`}
                accessibilityState={{ checked: on }}
                hitSlop={4}
                // Tapping a filled circle takes back that one and every one
                // after it; an empty one fills up to it.
                onPress={() => onPlusOnesIn(on ? index : number)}
                style={[styles.circle, on && styles.circleOn]}
              >
                <Text style={[styles.circleLabel, on && styles.circleLabelOn]}>
                  +{number}
                </Text>
              </Pressable>
            );
          })}
        </View>
      ) : (
        <View style={styles.plus}>
          <StepButton
            label="One fewer plus-one in"
            icon="minus"
            disabled={guest.plusOnesIn === 0}
            onPress={() => onPlusOnesIn(guest.plusOnesIn - 1)}
          />
          <Text style={styles.stepValue}>
            {guest.plusOnesIn}/{guest.plusOnes}
          </Text>
          <StepButton
            label="One more plus-one in"
            icon="plus"
            disabled={guest.plusOnesIn >= guest.plusOnes}
            onPress={() => onPlusOnesIn(guest.plusOnesIn + 1)}
          />
        </View>
      )}
    </View>
  );
}

function StepButton({
  label,
  icon,
  disabled,
  onPress,
}: {
  label: string;
  icon: "plus" | "minus";
  disabled: boolean;
  onPress: () => void;
}) {
  const Icon = icon === "plus" ? Plus : Minus;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      disabled={disabled}
      onPress={onPress}
      hitSlop={4}
      style={[styles.circle, disabled && { opacity: 0.35 }]}
    >
      <Icon color={colors.text} size={14} strokeWidth={3} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: space.md,
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  tick: {
    width: 38,
    height: 38,
    borderRadius: radius.pill,
    borderWidth: 2,
    borderColor: colors.borderHard,
    alignItems: "center",
    justifyContent: "center",
  },
  tickOn: { backgroundColor: colors.in, borderColor: colors.in },
  main: { flex: 1, minWidth: 0, gap: 2 },
  name: { ...type.body, fontFamily: fonts.bodyStrong, color: colors.text },
  nameDone: {
    color: colors.textFaint,
    textDecorationLine: "line-through",
  },
  sub: { ...type.caption, color: colors.textFaint },
  plus: { flexDirection: "row", alignItems: "center", gap: 6 },
  circle: {
    width: 32,
    height: 32,
    borderRadius: radius.pill,
    borderWidth: 2,
    borderColor: colors.borderStrong,
    alignItems: "center",
    justifyContent: "center",
  },
  circleOn: { backgroundColor: colors.in, borderColor: colors.in },
  circleLabel: { ...type.label, fontSize: 9, color: colors.textSoft },
  circleLabelOn: { color: colors.accentInk },
  stepValue: {
    ...type.label,
    fontSize: 11,
    color: colors.text,
    minWidth: 30,
    textAlign: "center",
  },
});
