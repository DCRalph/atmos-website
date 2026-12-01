import { useEffect, useMemo, useState } from "react";
import {
  FlatList,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { Hash, Search, X } from "lucide-react-native";

import { api, type RouterOutputs } from "@/lib/api";
import {
  guestDone,
  matchesSearch,
  useGuestCheckIn,
  type DoorGuest,
} from "@/lib/door";
import { colors, fonts, radius, space, type } from "@/lib/theme";
import { formatTimeAgo } from "@/lib/dates";
import { Caption, Loading, Pill } from "@/components/ui";
import { Chips } from "@/components/door/chips";
import { GuestRow } from "@/components/door/guest-row";
import { AccessBadge } from "@/components/door/access-badge";
import { PersonSheet } from "@/components/door/person-sheet";

type TicketRow = RouterOutputs["door"]["doorList"]["rows"][number];
type Filter = "all" | "notArrived" | "arrived";

const FILTERS = [
  { value: "all", label: "All" },
  { value: "notArrived", label: "To come" },
  { value: "arrived", label: "In" },
] as const satisfies readonly { value: Filter; label: string }[];

/**
 * A ticket number as printed under the QR: `ATN-4F7K2X-03`, or a lifetime
 * pass's. Anything with letters or digits either side of a dash is worth
 * offering as a straight lookup; the server decides what it actually is.
 */
const TICKET_NUMBER = /^[A-Z0-9]{2,}-[A-Z0-9-]{3,}$/;

/**
 * Find somebody: by name, email, order or ticket number, on the ticket list
 * and the guest list at once.
 *
 * Replaces the old Manual and List tabs, which made staff pick the right tab
 * before they could start typing. This opens over the camera with the
 * keyboard already up. A typed ticket number gets its own row at the top that
 * admits straight through the scan path, and admitting anybody closes the
 * sheet so the full-screen answer shows on the scanner behind it.
 */
export function FindSheet({
  eventId,
  isManager,
  visible,
  initialQuery,
  onAdmit,
  onClose,
  onDismissed,
}: {
  eventId: string;
  isManager: boolean;
  /**
   * Kept mounted while it slides away, so the caller can wait for
   * `onDismissed` before presenting anything else: iOS will not present a
   * screen over one that is still leaving.
   */
  visible: boolean;
  initialQuery?: string;
  /** Admit by ticket number through the scan path; the caller shows the answer. */
  onAdmit: (ticketNumber: string) => void;
  onClose: () => void;
  onDismissed: () => void;
}) {
  const [query, setQuery] = useState(initialQuery ?? "");
  const [debounced, setDebounced] = useState((initialQuery ?? "").trim());
  const [filter, setFilter] = useState<Filter>("all");
  const [openTicketId, setOpenTicketId] = useState<string | null>(null);

  // The ticket list runs to hundreds of rows on the server; the guest list is
  // already on the phone and filters on every keystroke.
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(query.trim()), 200);
    return () => clearTimeout(timer);
  }, [query]);

  const tickets = api.door.doorList.useInfiniteQuery(
    { eventId, search: debounced, filter, limit: 40 },
    {
      getNextPageParam: (page) => page.nextCursor ?? undefined,
      placeholderData: (previous) => previous,
    },
  );
  const guestList = api.door.guestList.useQuery({ eventId });
  const checkIn = useGuestCheckIn(eventId);

  const typed = query.trim().toUpperCase();
  const asNumber = TICKET_NUMBER.test(typed) ? typed : null;

  const guests = useMemo(() => {
    const needle = query.trim();
    return (guestList.data ?? []).filter(
      (guest) =>
        (!needle ||
          matchesSearch(guest.name, needle) ||
          (guest.note ? matchesSearch(guest.note, needle) : false)) &&
        (filter === "all" ||
          (filter === "arrived" ? guest.arrivedAt != null : !guestDone(guest))),
    );
  }, [guestList.data, query, filter]);

  const ticketRows = tickets.data?.pages.flatMap((page) => page.rows) ?? [];
  const items: Item[] = [
    ...(asNumber ? [{ kind: "number" as const, value: asNumber }] : []),
    ...guests.map((guest) => ({ kind: "guest" as const, guest })),
    ...ticketRows.map((ticket) => ({ kind: "ticket" as const, ticket })),
  ];

  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="pageSheet"
      onRequestClose={onClose}
      onDismiss={onDismissed}
    >
      <View style={styles.sheet}>
        <View style={styles.top}>
          <View style={styles.field}>
            <Search color={colors.textFaint} size={18} strokeWidth={2.4} />
            <TextInput
              value={query}
              onChangeText={setQuery}
              autoFocus
              placeholder="Name, email or ticket number"
              placeholderTextColor={colors.textFaint}
              autoCapitalize="none"
              autoCorrect={false}
              returnKeyType="go"
              onSubmitEditing={() => {
                if (asNumber) onAdmit(asNumber);
              }}
              style={styles.input}
            />
            {query ? (
              <Pressable
                accessibilityLabel="Clear"
                hitSlop={10}
                onPress={() => setQuery("")}
              >
                <X color={colors.textFaint} size={18} strokeWidth={2.4} />
              </Pressable>
            ) : null}
          </View>
          <Pressable onPress={onClose} hitSlop={10}>
            <Text style={styles.done}>Done</Text>
          </Pressable>
        </View>

        <View style={styles.filters}>
          <Chips options={FILTERS} value={filter} onChange={setFilter} />
        </View>

        <FlatList
          data={items}
          keyExtractor={itemKey}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          contentContainerStyle={styles.list}
          onEndReachedThreshold={0.5}
          onEndReached={() => {
            if (tickets.hasNextPage && !tickets.isFetchingNextPage) {
              void tickets.fetchNextPage();
            }
          }}
          ListEmptyComponent={
            tickets.isPending ? (
              <Loading />
            ) : (
              <Caption style={styles.empty}>
                {debounced ? "Nobody matches that." : "Nobody here yet."}
              </Caption>
            )
          }
          renderItem={({ item }) =>
            item.kind === "number" ? (
              <NumberRow value={item.value} onAdmit={onAdmit} />
            ) : item.kind === "guest" ? (
              <GuestRow
                guest={item.guest}
                onArrived={(arrived) => checkIn.setArrived(item.guest, arrived)}
                onPlusOnesIn={(count) =>
                  checkIn.setPlusOnesIn(item.guest, count)
                }
              />
            ) : (
              <TicketItem
                ticket={item.ticket}
                onOpen={() => setOpenTicketId(item.ticket.id)}
                onAdmit={() => onAdmit(item.ticket.ticketNumber)}
              />
            )
          }
        />
      </View>

      {openTicketId ? (
        <PersonSheet
          eventId={eventId}
          ticketId={openTicketId}
          isManager={isManager}
          onClose={() => setOpenTicketId(null)}
          onAdmit={(ticketNumber) => {
            setOpenTicketId(null);
            onAdmit(ticketNumber);
          }}
        />
      ) : null}
    </Modal>
  );
}

type Item =
  | { kind: "number"; value: string }
  | { kind: "guest"; guest: DoorGuest }
  | { kind: "ticket"; ticket: TicketRow };

function itemKey(item: Item): string {
  switch (item.kind) {
    case "number":
      return "number";
    case "guest":
      return `guest-${item.guest.id}`;
    case "ticket":
      return `ticket-${item.ticket.id}`;
  }
}

/** The typed ticket number, ready to look up and admit. */
function NumberRow({
  value,
  onAdmit,
}: {
  value: string;
  onAdmit: (ticketNumber: string) => void;
}) {
  return (
    <View style={styles.row}>
      <View style={styles.icon}>
        <Hash color={colors.text} size={16} strokeWidth={2.4} />
      </View>
      <View style={styles.main}>
        <Text numberOfLines={1} style={styles.mono}>
          {value}
        </Text>
        <Text style={styles.sub}>Ticket number</Text>
      </View>
      <Action label="Look up" onPress={() => onAdmit(value)} />
    </View>
  );
}

function TicketItem({
  ticket,
  onOpen,
  onAdmit,
}: {
  ticket: TicketRow;
  onOpen: () => void;
  onAdmit: () => void;
}) {
  const isIn = ticket.admittedAt != null && ticket.departedAt == null;
  return (
    <View style={styles.row}>
      <Pressable onPress={onOpen} style={styles.main}>
        <Text numberOfLines={1} style={styles.name}>
          {ticket.attendeeName ?? ticket.buyerName ?? "No name given"}
        </Text>
        <Text numberOfLines={1} style={styles.sub}>
          {ticket.tierName} · {ticket.ticketNumber}
          {ticket.isComp ? " · comp" : ""}
        </Text>
        <AccessBadge level={ticket.accessLevel} size="small" onlyElevated />
        {ticket.denial && !isIn ? (
          <Text numberOfLines={1} style={[styles.sub, { color: colors.deny }]}>
            Refused {formatTimeAgo(ticket.denial.at)}
          </Text>
        ) : null}
        {ticket.status !== "VALID" ? (
          <Text style={[styles.sub, { color: colors.warn }]}>
            {ticket.status.toLowerCase()}
          </Text>
        ) : null}
      </Pressable>
      {isIn && ticket.admittedAt ? (
        <Pill tone="in">{`In ${formatTimeAgo(new Date(ticket.admittedAt))}`}</Pill>
      ) : (
        <Action label="Admit" onPress={onAdmit} />
      )}
    </View>
  );
}

function Action({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      hitSlop={6}
      style={({ pressed }) => [styles.action, pressed && { opacity: 0.7 }]}
    >
      <Text style={styles.actionLabel}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  sheet: { flex: 1, backgroundColor: colors.surface },
  top: {
    flexDirection: "row",
    alignItems: "center",
    gap: space.md,
    paddingHorizontal: space.lg,
    paddingTop: space.lg,
  },
  field: {
    flex: 1,
    height: 48,
    flexDirection: "row",
    alignItems: "center",
    gap: space.sm,
    paddingHorizontal: space.md,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    backgroundColor: colors.bg,
  },
  input: {
    flex: 1,
    height: "100%",
    color: colors.text,
    fontFamily: fonts.body,
    fontSize: 17,
  },
  done: { ...type.label, fontSize: 11, color: colors.text },
  filters: { paddingHorizontal: space.lg, paddingVertical: space.md },
  list: { paddingHorizontal: space.lg, paddingBottom: 120 },
  empty: { textAlign: "center", marginTop: space.xl },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: space.md,
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  icon: {
    width: 38,
    height: 38,
    borderRadius: radius.pill,
    backgroundColor: "rgba(255,255,255,0.10)",
    alignItems: "center",
    justifyContent: "center",
  },
  main: { flex: 1, minWidth: 0, gap: 2 },
  name: { ...type.body, fontFamily: fonts.bodyStrong, color: colors.text },
  mono: { ...type.mono, fontSize: 17, color: colors.text, letterSpacing: 1 },
  sub: { ...type.caption, color: colors.textFaint },
  action: {
    height: 38,
    paddingHorizontal: 16,
    borderRadius: radius.pill,
    borderWidth: 2,
    borderColor: colors.borderStrong,
    alignItems: "center",
    justifyContent: "center",
  },
  actionLabel: { ...type.label, fontSize: 10, color: colors.text },
});
