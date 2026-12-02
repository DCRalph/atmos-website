import { useMemo, useState } from "react";
import { useLocalSearchParams } from "expo-router";
import { FlatList, StyleSheet, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Plus, Search } from "lucide-react-native";

import { api } from "@/lib/api";
import {
  guestDone,
  matchesSearch,
  useGuestCheckIn,
  type DoorGuest,
} from "@/lib/door";
import { colors, fonts, radius, space } from "@/lib/theme";
import { Button, Caption, Loading, Notice } from "@/components/ui";
import { useDoorHeaderSpace } from "@/components/door/door-header";
import { Chips } from "@/components/door/chips";
import { GuestRow } from "@/components/door/guest-row";
import { GuestSheet } from "@/components/door/guest-sheet";

type Filter = "toCome" | "in" | "all";

/**
 * The guest list: names, and how many each can bring.
 *
 * Built for ticking people off as fast as they reach the front: the whole list
 * is on the phone, so search narrows on every keystroke, and a tap on the
 * circle checks somebody in without a confirm step. "To come" is the default
 * view, so the list shrinks as the night goes on and a checked-in name drops
 * out of the way. Long-press a name to edit or remove it.
 */
export default function GuestsScreen() {
  const { eventId } = useLocalSearchParams<{ eventId: string }>();
  const insets = useSafeAreaInsets();
  const headerSpace = useDoorHeaderSpace();
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<Filter>("toCome");
  const [editing, setEditing] = useState<DoorGuest | "new" | null>(null);

  const list = api.door.guestList.useQuery(
    { eventId },
    // Other doors tick people off too; a name ticked at the side door should
    // not look like it is still to come here for long.
    { refetchInterval: 15_000 },
  );
  const checkIn = useGuestCheckIn(eventId);

  const guests = list.data ?? [];
  const people = guests.reduce((sum, guest) => sum + 1 + guest.plusOnes, 0);
  const peopleIn = guests.reduce(
    (sum, guest) => sum + (guest.arrivedAt ? 1 : 0) + guest.plusOnesIn,
    0,
  );

  const shown = useMemo(() => {
    const needle = search.trim();
    return guests.filter(
      (guest) =>
        (!needle ||
          matchesSearch(guest.name, needle) ||
          (guest.note ? matchesSearch(guest.note, needle) : false)) &&
        (filter === "all" ||
          (filter === "in" ? guest.arrivedAt != null : !guestDone(guest))),
    );
  }, [guests, search, filter]);

  // Search and filters ride at the top of the list, so they scroll up behind
  // the header's glass with the names instead of cutting them off.
  const header = (
    <View style={[styles.top, { paddingTop: headerSpace }]}>
      <View style={styles.field}>
        <Search color={colors.textFaint} size={18} strokeWidth={2.4} />
        <TextInput
          value={search}
          onChangeText={setSearch}
          placeholder="Search guests"
          placeholderTextColor={colors.textFaint}
          autoCorrect={false}
          clearButtonMode="while-editing"
          style={styles.input}
        />
      </View>
      <View style={styles.filters}>
        <View style={{ flex: 1 }}>
          <Chips
            options={[
              { value: "toCome", label: "To come" },
              { value: "in", label: "In" },
              { value: "all", label: `All ${guests.length}` },
            ]}
            value={filter}
            onChange={setFilter}
          />
        </View>
        <Caption>{`${peopleIn} of ${people} in`}</Caption>
      </View>
    </View>
  );

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <FlatList
        data={list.isPending ? [] : shown}
        ListHeaderComponent={header}
        scrollIndicatorInsets={{ top: headerSpace }}
        keyExtractor={(guest) => guest.id}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        contentContainerStyle={[
          styles.list,
          { paddingBottom: insets.bottom + 96 },
        ]}
        ListEmptyComponent={
          list.isPending ? (
            <Loading />
          ) : guests.length === 0 ? (
            <Notice
              title="No guests yet"
              detail="Add names here as they come in, with how many each can bring."
            />
          ) : (
            <Caption style={styles.empty}>
              {search.trim()
                ? "Nobody on the list matches that."
                : filter === "toCome"
                  ? "Everybody on the list is in."
                  : "Nobody checked in yet."}
            </Caption>
          )
        }
        renderItem={({ item }) => (
          <GuestRow
            guest={item}
            onArrived={(arrived) => checkIn.setArrived(item, arrived)}
            onPlusOnesIn={(count) => checkIn.setPlusOnesIn(item, count)}
            onLongPress={() => setEditing(item)}
          />
        )}
      />

      <View
        style={[styles.footer, { paddingBottom: insets.bottom + space.sm }]}
      >
        <Button icon={Plus} onPress={() => setEditing("new")}>
          Add a guest
        </Button>
      </View>

      {editing ? (
        <GuestSheet
          eventId={eventId}
          guest={editing === "new" ? undefined : editing}
          onClose={() => setEditing(null)}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  top: { gap: space.md, paddingBottom: space.sm },
  field: {
    height: 48,
    flexDirection: "row",
    alignItems: "center",
    gap: space.sm,
    paddingHorizontal: space.md,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    backgroundColor: colors.surface,
  },
  input: {
    flex: 1,
    height: "100%",
    color: colors.text,
    fontFamily: fonts.body,
    fontSize: 17,
  },
  filters: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: space.md,
  },
  list: { paddingHorizontal: space.lg },
  empty: { textAlign: "center", marginTop: space.xl },
  footer: {
    position: "absolute",
    left: space.lg,
    right: space.lg,
    bottom: 0,
  },
});
