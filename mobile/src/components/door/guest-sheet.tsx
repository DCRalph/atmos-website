import { useState } from "react";
import {
  Alert,
  KeyboardAvoidingView,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import * as Haptics from "expo-haptics";
import { Minus, Plus } from "lucide-react-native";

import { api } from "@/lib/api";
import type { DoorGuest } from "@/lib/door";
import { colors, fonts, radius, space, type } from "@/lib/theme";
import { Button, Caption } from "@/components/ui";

/**
 * Add a name to the guest list, or change one.
 *
 * Name first with the keyboard up, then who they are with and how many they
 * can bring. "Add and check in" is there because the usual reason to add a
 * name at the door is that the person is standing in front of you.
 */
export function GuestSheet({
  eventId,
  guest,
  onClose,
}: {
  eventId: string;
  /** Editing this guest; adding a new one when absent. */
  guest?: DoorGuest;
  onClose: () => void;
}) {
  const [name, setName] = useState(guest?.name ?? "");
  const [note, setNote] = useState(guest?.note ?? "");
  const [plusOnes, setPlusOnes] = useState(guest?.plusOnes ?? 0);
  const utils = api.useUtils();

  const refresh = () => {
    void utils.door.guestList.invalidate({ eventId });
    void utils.door.summary.invalidate({ eventId });
  };
  const done = () => {
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    refresh();
    onClose();
  };

  const checkIn = api.door.checkInGuest.useMutation({ onSettled: done });
  const add = api.door.addGuest.useMutation();
  const update = api.door.updateGuest.useMutation({ onSuccess: done });
  const remove = api.door.removeGuest.useMutation({ onSuccess: done });

  const error = add.error ?? update.error ?? remove.error;
  const pending = add.isPending || update.isPending || checkIn.isPending;
  const valid = name.trim().length > 0;

  const save = (andCheckIn: boolean) => {
    if (!valid) return;
    const fields = { eventId, name: name.trim(), note: note.trim(), plusOnes };
    if (guest) {
      update.mutate({ ...fields, guestId: guest.id });
      return;
    }
    add.mutate(fields, {
      onSuccess: (created) => {
        if (andCheckIn) {
          checkIn.mutate({ eventId, guestId: created.id, arrived: true });
        } else {
          done();
        }
      },
    });
  };

  return (
    <Modal
      visible
      animationType="slide"
      presentationStyle="formSheet"
      onRequestClose={onClose}
    >
      <KeyboardAvoidingView behavior="padding" style={styles.sheet}>
        <View style={styles.top}>
          <Text style={styles.title}>{guest ? "Edit guest" : "Add a guest"}</Text>
          <Pressable onPress={onClose} hitSlop={10}>
            <Text style={styles.cancel}>Cancel</Text>
          </Pressable>
        </View>

        <TextInput
          value={name}
          onChangeText={setName}
          autoFocus={!guest}
          placeholder="Name"
          placeholderTextColor={colors.textFaint}
          autoCapitalize="words"
          autoCorrect={false}
          returnKeyType="next"
          style={styles.input}
        />
        <TextInput
          value={note}
          onChangeText={setNote}
          placeholder="With (artist, promoter, venue)"
          placeholderTextColor={colors.textFaint}
          autoCapitalize="words"
          style={styles.input}
        />

        <View style={styles.plusRow}>
          <View style={{ flex: 1 }}>
            <Text style={styles.label}>Plus-ones</Text>
            <Caption>How many people they can bring.</Caption>
          </View>
          <Step
            label="One fewer"
            icon={Minus}
            disabled={plusOnes === 0}
            onPress={() => setPlusOnes(plusOnes - 1)}
          />
          <Text style={styles.plusValue}>{plusOnes}</Text>
          <Step
            label="One more"
            icon={Plus}
            disabled={plusOnes >= 20}
            onPress={() => setPlusOnes(plusOnes + 1)}
          />
        </View>

        {error ? (
          <Caption style={{ color: colors.deny }}>{error.message}</Caption>
        ) : null}

        <View style={styles.actions}>
          {guest ? (
            <>
              <Button
                variant="outline"
                style={{ flex: 1 }}
                loading={remove.isPending}
                onPress={() =>
                  Alert.alert(`Remove ${guest.name}?`, undefined, [
                    { text: "Cancel", style: "cancel" },
                    {
                      text: "Remove",
                      style: "destructive",
                      onPress: () =>
                        remove.mutate({ eventId, guestId: guest.id }),
                    },
                  ])
                }
              >
                Remove
              </Button>
              <Button
                style={{ flex: 1 }}
                disabled={!valid}
                loading={pending}
                onPress={() => save(false)}
              >
                Save
              </Button>
            </>
          ) : (
            <>
              <Button
                variant="outline"
                style={{ flex: 1 }}
                disabled={!valid || pending}
                onPress={() => save(false)}
              >
                Add
              </Button>
              <Button
                style={{ flex: 1 }}
                disabled={!valid}
                loading={pending}
                onPress={() => save(true)}
              >
                Add and check in
              </Button>
            </>
          )}
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

function Step({
  label,
  icon: Icon,
  disabled,
  onPress,
}: {
  label: string;
  icon: typeof Plus;
  disabled: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      disabled={disabled}
      onPress={onPress}
      hitSlop={6}
      style={[styles.step, disabled && { opacity: 0.35 }]}
    >
      <Icon color={colors.text} size={18} strokeWidth={2.75} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  sheet: {
    flex: 1,
    backgroundColor: colors.surface,
    padding: space.lg,
    gap: space.md,
  },
  top: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: space.sm,
  },
  title: { ...type.display, fontSize: 17, color: colors.text },
  cancel: { ...type.label, color: colors.textSoft },
  input: {
    height: 52,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    backgroundColor: colors.bg,
    paddingHorizontal: space.md,
    color: colors.text,
    fontFamily: fonts.body,
    fontSize: 17,
  },
  plusRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: space.md,
    paddingVertical: space.sm,
  },
  label: { ...type.label, color: colors.text, marginBottom: 2 },
  plusValue: {
    ...type.display,
    fontSize: 22,
    color: colors.text,
    minWidth: 30,
    textAlign: "center",
    fontVariant: ["tabular-nums"],
  },
  step: {
    width: 44,
    height: 44,
    borderRadius: radius.pill,
    borderWidth: 2,
    borderColor: colors.borderStrong,
    alignItems: "center",
    justifyContent: "center",
  },
  actions: { flexDirection: "row", gap: space.sm, marginTop: space.sm },
});
