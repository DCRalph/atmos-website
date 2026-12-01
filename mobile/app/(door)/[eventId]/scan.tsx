import { useCallback, useRef, useState } from "react";
import { CameraView, useCameraPermissions } from "expo-camera";
import * as Haptics from "expo-haptics";
import { useLocalSearchParams, useRouter } from "expo-router";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Flashlight, FlashlightOff, Plus, Search } from "lucide-react-native";

import { api } from "@/lib/api";
import { labelArg, useDeviceLabel } from "@/lib/device-label";
import { useDoorSummary } from "@/lib/door";
import { colors, radius, space, type } from "@/lib/theme";
import { Button, IconButton, Loading } from "@/components/ui";
import { Glass } from "@/components/glass";
import { useDoorHeaderSpace } from "@/components/door/door-header";
import { ScanResult, type ScanOutcome } from "@/components/door/scan-result";
import { CameraNeeded } from "@/components/door/camera-needed";
import { RecentScans } from "@/components/door/recent-scans";
import { HeadcountDock } from "@/components/door/headcount-dock";
import { FindSheet } from "@/components/door/find-sheet";

/**
 * The scanner, and the door's home.
 *
 * Everything a busy line needs is on this one screen: the camera, the last
 * few scans, the room's count with its in/out clicker, Find (anybody, by name
 * or typed ticket number) and Sell. Find is a sheet over the camera rather
 * than another tab, so the camera never unmounts and is ready the moment the
 * sheet goes.
 *
 * The camera is paused whenever a result or sheet is on screen or a scan is in
 * flight; without that, a second code drifting into frame queues an admission
 * nobody asked for while staff are still reading the first answer.
 */
export default function ScanScreen() {
  const { eventId } = useLocalSearchParams<{ eventId: string }>();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const headerSpace = useDoorHeaderSpace();

  const [permission, requestPermission] = useCameraPermissions();
  const [outcome, setOutcome] = useState<ScanOutcome | null>(null);
  const [finding, setFinding] = useState<{ query?: string } | null>(null);
  // True from opening Find until its sheet has fully gone. A result waits for
  // it, since iOS cannot present one screen over another that is leaving.
  const [findMounted, setFindMounted] = useState(false);
  const [torch, setTorch] = useState(false);
  const camera = useCameraControls();
  /** Guards against the same code firing repeatedly while the sheet animates. */
  const lastToken = useRef<string | null>(null);

  const { deviceLabel } = useDeviceLabel();
  const summary = useDoorSummary(eventId);
  const utils = api.useUtils();
  const isManager = summary.data?.isManager ?? false;

  const settle = useCallback(
    async (result: ScanOutcome) => {
      setOutcome(result);
      await Haptics.notificationAsync(
        result.admit
          ? Haptics.NotificationFeedbackType.Success
          : result.result === "DUPLICATE"
            ? Haptics.NotificationFeedbackType.Warning
            : Haptics.NotificationFeedbackType.Error,
      );
      void utils.door.summary.invalidate({ eventId });
      void utils.door.doorList.invalidate();
      void utils.door.orderTickets.invalidate();
    },
    [eventId, utils],
  );

  const scan = api.door.scan.useMutation({
    onSuccess: (result) => void settle(result as ScanOutcome),
    onError: async () => {
      await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
      lastToken.current = null;
    },
  });

  // Typed numbers and list admits go through the same server path as a scan,
  // so they get the same duplicate check and the same full-screen answer.
  const admit = api.door.admitByTicketNumber.useMutation({
    onSuccess: (result) => void settle(result as ScanOutcome),
    onError: async () => {
      await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
    },
  });

  const busy = scan.isPending || admit.isPending;
  const paused = outcome != null || findMounted || busy;

  const onScanned = useCallback(
    ({ data }: { data: string }) => {
      if (paused) return;
      if (lastToken.current === data) return;
      lastToken.current = data;
      scan.mutate({ eventId, token: data, deviceLabel: labelArg(deviceLabel) });
    },
    [eventId, paused, scan, deviceLabel],
  );

  const dismiss = useCallback(() => {
    setOutcome(null);
    lastToken.current = null;
  }, []);

  const openFind = (query?: string) => {
    admit.reset();
    setFinding({ query });
    setFindMounted(true);
  };

  const admitNumber = (ticketNumber: string) => {
    setFinding(null);
    admit.mutate({
      eventId,
      ticketNumber,
      deviceLabel: labelArg(deviceLabel),
    });
  };

  if (!permission) return <Loading label="Checking camera" />;

  if (!permission.granted) {
    return (
      <CameraNeeded
        detail="Scanning tickets needs the camera. Nothing is recorded: frames are read on the phone and discarded."
        canAskAgain={permission.canAskAgain}
        onAllow={() => void requestPermission()}
      />
    );
  }

  const hint = busy
    ? "Checking…"
    : admit.isError
      ? admit.error.message
      : "Point at the ticket QR";

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      {/* The camera is the whole screen; everything else floats over it,
          the door's header included. Pinch anywhere on it to zoom. */}
      <GestureDetector gesture={camera.pinch}>
        <CameraView
          style={StyleSheet.absoluteFill}
          facing="back"
          barcodeScannerSettings={{ barcodeTypes: ["qr"] }}
          onBarcodeScanned={paused ? undefined : onScanned}
          enableTorch={torch}
          zoom={camera.zoom}
          selectedLens={camera.lens ?? undefined}
          onAvailableLensesChanged={({ lenses }) => camera.setLenses(lenses)}
        />
      </GestureDetector>

      <View pointerEvents="none" style={styles.aim}>
        <View style={styles.reticle}>
          <View style={[styles.corner, styles.tl]} />
          <View style={[styles.corner, styles.tr]} />
          <View style={[styles.corner, styles.bl]} />
          <View style={[styles.corner, styles.br]} />
        </View>
        <Text style={[styles.hint, admit.isError && { color: colors.deny }]}>
          {hint}
        </Text>
      </View>

      {/* Camera controls, under the header: lenses centred, torch on the
          right where the thumb holding the phone reaches it. */}
      <View
        pointerEvents="box-none"
        style={[styles.controls, { top: headerSpace }]}
      >
        <View style={{ width: 46 }} />
        {camera.choices.length > 1 ? (
          <Glass dark style={styles.lenses}>
            {camera.choices.map((choice) => {
              const on = choice.lens === camera.lens;
              return (
                <Pressable
                  key={choice.lens}
                  accessibilityRole="button"
                  accessibilityLabel={choice.name}
                  accessibilityState={{ selected: on }}
                  onPress={() => camera.choose(choice.lens)}
                  hitSlop={6}
                  style={[styles.lens, on && styles.lensOn]}
                >
                  <Text style={[styles.lensLabel, on && styles.lensLabelOn]}>
                    {choice.label}
                  </Text>
                </Pressable>
              );
            })}
          </Glass>
        ) : (
          <View />
        )}
        <IconButton
          label={torch ? "Torch off" : "Torch on"}
          icon={torch ? FlashlightOff : Flashlight}
          size={46}
          onPress={() => setTorch(!torch)}
        />
      </View>

      <View
        style={[styles.bottom, { paddingBottom: insets.bottom + space.sm }]}
      >
        <Glass dark style={styles.panel}>
          <RecentScans eventId={eventId} isManager={isManager} />
        </Glass>
        <HeadcountDock eventId={eventId} />
        <View style={styles.actions}>
          <Button
            variant="glass"
            icon={Search}
            style={{ flex: 1 }}
            onPress={() => openFind()}
          >
            Find
          </Button>
          <Button
            icon={Plus}
            style={{ flex: 1 }}
            onPress={() =>
              router.replace({
                pathname: "/(door)/[eventId]/sell",
                params: { eventId },
              })
            }
          >
            Sell
          </Button>
        </View>
      </View>

      {findMounted ? (
        <FindSheet
          eventId={eventId}
          isManager={isManager}
          visible={finding != null}
          initialQuery={finding?.query}
          onAdmit={admitNumber}
          onClose={() => setFinding(null)}
          onDismissed={() => setFindMounted(false)}
        />
      ) : null}

      {outcome && !findMounted ? (
        <ScanResult
          eventId={eventId}
          outcome={outcome}
          isManager={isManager}
          onDismiss={dismiss}
          onFind={(query) => {
            dismiss();
            // The answer fades out first; Find cannot slide in over it.
            setTimeout(() => openFind(query), SHEET_SETTLE_MS);
          }}
        />
      ) : null}
    </View>
  );
}

/** Long enough for a full-screen answer to finish leaving. */
const SHEET_SETTLE_MS = 400;

/** How far one pinch can zoom; past this a QR is noise, not detail. */
const MAX_ZOOM = 0.6;

/**
 * The back camera's lenses, as buttons, and pinch to zoom.
 *
 * iOS names each physical lens ("Back Ultra Wide Camera"); the virtual
 * multi-lens cameras ("Back Dual Wide Camera") switch on their own and would
 * only confuse a button row, so they are left out. The ultra wide is the one
 * that matters at a door: it focuses closest, so a phone held right up to the
 * scanner still reads.
 *
 * `zoom` is expo-camera's 0 to 1 share of the lens's range, which it maps on a
 * curve, so a pinch moves it by the log of the scale rather than the scale.
 */
function useCameraControls() {
  const [lenses, setLenses] = useState<string[]>([]);
  const [lens, setLens] = useState<string | null>(null);
  const [zoom, setZoom] = useState(0);
  const start = useRef(0);

  const choices = LENSES.flatMap((known) => {
    const name = lenses.find((candidate) => known.match.test(candidate));
    return name ? [{ lens: name, name, label: known.label }] : [];
  });
  // The wide lens is the default when none has been picked.
  const current =
    lens ?? choices.find((choice) => choice.label === "1×")?.lens ?? null;

  const pinch = Gesture.Pinch()
    .runOnJS(true)
    .onStart(() => {
      start.current = zoom;
    })
    .onUpdate(({ scale }) => {
      const next = start.current + Math.log(scale) / Math.log(12);
      setZoom(Math.min(MAX_ZOOM, Math.max(0, next)));
    });

  return {
    pinch,
    zoom,
    lens: current,
    choices,
    setLenses,
    choose: (next: string) => {
      void Haptics.selectionAsync();
      setLens(next);
      setZoom(0);
    },
  };
}

const LENSES = [
  { match: /^Back Ultra Wide Camera$/i, label: ".5" },
  { match: /^Back Camera$/i, label: "1×" },
  { match: /^Back Telephoto Camera$/i, label: "Tele" },
] as const;

const CORNER = 36;

const styles = StyleSheet.create({
  aim: {
    ...StyleSheet.absoluteFill,
    alignItems: "center",
    justifyContent: "center",
    paddingBottom: 160,
  },
  // Square: it frames the image, and imagery never takes a radius.
  reticle: { width: 220, height: 220 },
  corner: {
    position: "absolute",
    width: CORNER,
    height: CORNER,
    borderColor: colors.accent,
  },
  tl: { top: 0, left: 0, borderTopWidth: 3, borderLeftWidth: 3 },
  tr: { top: 0, right: 0, borderTopWidth: 3, borderRightWidth: 3 },
  bl: { bottom: 0, left: 0, borderBottomWidth: 3, borderLeftWidth: 3 },
  br: { bottom: 0, right: 0, borderBottomWidth: 3, borderRightWidth: 3 },
  hint: {
    ...type.label,
    fontSize: 11,
    color: colors.text,
    marginTop: space.lg,
    textAlign: "center",
    paddingHorizontal: space.xl,
  },
  controls: {
    position: "absolute",
    left: space.lg,
    right: space.lg,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  lenses: {
    flexDirection: "row",
    gap: 4,
    padding: 4,
    borderRadius: radius.pill,
  },
  lens: {
    minWidth: 44,
    height: 36,
    paddingHorizontal: 10,
    borderRadius: radius.pill,
    alignItems: "center",
    justifyContent: "center",
  },
  lensOn: { backgroundColor: "rgba(255,255,255,0.18)" },
  lensLabel: { ...type.label, fontSize: 11, color: colors.textSoft },
  lensLabelOn: { color: colors.accent },
  bottom: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    paddingHorizontal: space.lg,
    gap: space.sm,
  },
  // The site's panel shape: rounded, with one hard corner.
  panel: {
    padding: 6,
    borderRadius: radius.lg,
    borderBottomLeftRadius: 0,
  },
  actions: { flexDirection: "row", gap: space.sm },
});
