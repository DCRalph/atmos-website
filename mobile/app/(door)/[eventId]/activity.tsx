import { useState } from "react";
import { useLocalSearchParams } from "expo-router";
import { Pressable, ScrollView, StyleSheet, View } from "react-native";

import { api } from "@/lib/api";
import { colors, fonts, radius, space } from "@/lib/theme";
import { formatTimeAgo } from "@/lib/dates";
import { denyReasonLabel } from "~/lib/ticketing/deny-reasons";
import { scanResultLabel } from "~/lib/ticketing/scan-results";
import { scanToneColor } from "@/lib/scan-tone";
import { Body, Caption, Loading, Notice } from "@/components/ui";
import { useDoorHeaderSpace } from "@/components/door/door-header";
import { Chips } from "@/components/door/chips";
import { PersonSheet } from "@/components/door/person-sheet";

/**
 * What has happened on this door.
 *
 * The scan tab's recent list answers "what did I just do" for one phone. This
 * is the question a manager asks instead — what happened across every door in
 * the last ten minutes, and who did it — which nothing answered before. Rows
 * open the person, because "what happened" is always followed by "and who was
 * that".
 */

const FILTERS = [
  { value: "all", label: "All" },
  { value: "refused", label: "Refused" },
  { value: "overrides", label: "Overrides" },
  { value: "notes", label: "Notes" },
] as const;

export default function ActivityScreen() {
  const { eventId } = useLocalSearchParams<{ eventId: string }>();
  const headerSpace = useDoorHeaderSpace();
  const [filter, setFilter] =
    useState<(typeof FILTERS)[number]["value"]>("all");
  const [openTicketId, setOpenTicketId] = useState<string | null>(null);

  const summary = api.door.summary.useQuery(
    { eventId },
    { enabled: !!eventId, refetchInterval: 15_000 },
  );
  // Polled: this is the screen somebody leaves open on the shelf behind the
  // door, and a feed that only moves when you pull it is not a feed.
  const feed = api.door.activity.useQuery(
    { eventId, filter },
    { enabled: !!eventId, refetchInterval: 10_000 },
  );

  const rows = feed.data ?? [];

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      {/* The filters scroll with the feed, so both pass behind the header's
          glass instead of the feed being cut off under a fixed row. */}
      <ScrollView
        scrollIndicatorInsets={{ top: headerSpace }}
        contentContainerStyle={{
          paddingTop: headerSpace,
          paddingHorizontal: space.lg,
          paddingBottom: space.xxl,
          gap: space.sm,
        }}
      >
        <View style={styles.filters}>
          <Chips
            options={FILTERS}
            value={filter}
            onChange={setFilter}
            bleed={space.lg}
          />
        </View>

        {feed.isPending ? (
          <Loading />
        ) : rows.length === 0 ? (
          <Notice
            title={
              filter === "all" ? "Nothing yet tonight" : "Nothing under that"
            }
            detail="Scans appear here as they happen, from every door."
          />
        ) : (
          rows.map((row) => {
            const tone = scanToneColor(row.result);
            const name =
              row.ticket?.attendeeName ?? row.ticket?.ticketNumber ?? null;
            return (
              <Pressable
                key={row.id}
                disabled={!row.ticket}
                onPress={() =>
                  row.ticket ? setOpenTicketId(row.ticket.id) : undefined
                }
                style={styles.row}
              >
                <View style={[styles.dot, { backgroundColor: tone }]} />
                <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                  <Body
                    numberOfLines={1}
                    style={{ fontFamily: fonts.bodyStrong, color: tone }}
                  >
                    {scanResultLabel(row.result)}
                    {name ? ` · ${name}` : ""}
                  </Body>
                  {row.reason || row.note ? (
                    <Caption numberOfLines={2}>
                      {row.reason ? denyReasonLabel(row.reason) : ""}
                      {row.reason && row.note ? " — " : ""}
                      {row.note ?? ""}
                    </Caption>
                  ) : null}
                  <Caption>
                    {formatTimeAgo(row.at)}
                    {row.by ? ` · ${row.by}` : ""}
                    {row.device ? ` · ${row.device}` : ""}
                  </Caption>
                </View>
              </Pressable>
            );
          })
        )}
      </ScrollView>

      {openTicketId ? (
        <PersonSheet
          eventId={eventId}
          ticketId={openTicketId}
          isManager={summary.data?.isManager ?? false}
          onClose={() => setOpenTicketId(null)}
          onAdmit={() => setOpenTicketId(null)}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  filters: { paddingBottom: space.sm },
  row: {
    flexDirection: "row",
    gap: space.md,
    padding: space.md,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
  },
  dot: { width: 8, height: 8, marginTop: 6 },
});
