import { useCallback, useEffect, useState } from "react";
import * as SecureStore from "expo-secure-store";
import { useRouter } from "expo-router";
import { Image } from "expo-image";
import { Modal, ScrollView, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { colors, radius, space, stroke } from "@/lib/theme";
import { Body, Button, Title } from "@/components/ui";
import { TapToPayDisclaimer } from "@/components/door/tap-to-pay-disclaimer";

/**
 * The Tap to Pay on iPhone launch splash.
 *
 * Apple's App Review checklist 3.2 (recommended) and **6.2 (required)**: at
 * launch, a full-screen in-app splash must be shown to every eligible user at
 * least once, built from the 'Hero' in-app banner in the Tap to Pay on iPhone
 * Marketing Guide.
 *
 * Whether it has been seen is a server fact, not a device one — see
 * `tapToPay.markSplashSeen`. A door runs on shared handsets that get reinstalled
 * and handed around, and "once per install" would mean both showing it to
 * people who have seen it and never showing it to people who have not.
 *
 * The picture is the photo from Apple's 'Evergreen Card' in-app splash modal
 * (Marketing Templates, July 2026, en-ANZ), cropped to leave out the template's
 * "[offer]" copy, which Atmos has no offer to fill. The words are Apple's
 * 'Value proposition' copy from the Marketing Guide copy blocks (ANZ, Sept
 * 2026), word for word, so do not edit them. A screen this size has room for
 * the full disclaimer (`TapToPayDisclaimer`), so it is shown in place of
 * "Terms apply.".
 */
/** Set by "Show splashes again", read and cleared on the next launch. */
const REPLAY_KEY = "atmos.splash.replay";

/**
 * Show the launch splash again the next time the app opens, even to somebody
 * the server has marked as having seen it. For rehearsing and recording the
 * App Review flows on a handset that has been through them already. Only this
 * phone: the server's record is untouched.
 */
export async function replaySplashesOnNextLaunch(): Promise<void> {
  await SecureStore.setItemAsync(REPLAY_KEY, "1");
}

export function TapToPaySplash() {
  const { user } = useAuth();
  const router = useRouter();
  const [dismissed, setDismissed] = useState(false);
  const [replay, setReplay] = useState(false);

  // Once per launch: this component mounts at the root and stays.
  useEffect(() => {
    void SecureStore.getItemAsync(REPLAY_KEY)
      .then((flag) => {
        if (!flag) return;
        setReplay(true);
        return SecureStore.deleteItemAsync(REPLAY_KEY);
      })
      .catch(() => undefined);
  }, []);

  // `doorStaffProcedure` on the server, so this is refused for anybody who is
  // not door staff — a punter never sees the splash and never asks twice.
  const announcement = api.tapToPay.announcement.useQuery(undefined, {
    enabled: !!user,
    retry: false,
    staleTime: 60 * 60 * 1000,
  });
  const markSeen = api.tapToPay.markSplashSeen.useMutation();

  const close = useCallback(
    (then?: () => void) => {
      setDismissed(true);
      // Recorded on dismissal rather than on mount: a splash that was drawn
      // while the phone was in somebody's pocket has not been seen.
      markSeen.mutate();
      then?.();
    },
    [markSeen],
  );

  // A replay still needs the server's answer, which only door staff get.
  const visible =
    !dismissed &&
    (announcement.data?.showSplash === true ||
      (replay && announcement.isSuccess));
  if (!visible) return null;

  return (
    <Modal visible animationType="fade" transparent={false}>
      <SplashBody
        onLearnMore={() => close(() => router.push("/(door)/tap-to-pay"))}
        onDismiss={() => close()}
      />
    </Modal>
  );
}

function SplashBody({
  onLearnMore,
  onDismiss,
}: {
  onLearnMore: () => void;
  onDismiss: () => void;
}) {
  const insets = useSafeAreaInsets();

  return (
    <View
      style={[
        styles.screen,
        { paddingTop: insets.top, paddingBottom: insets.bottom },
      ]}
    >
      <ScrollView contentContainerStyle={styles.body}>
        <Image
          source={require("../../assets/tap-to-pay-hero.jpg")}
          style={styles.hero}
          contentFit="cover"
          accessibilityLabel="A customer holds a contactless card to the top of an iPhone showing the Tap to Pay on iPhone screen"
        />

        <View style={{ gap: space.sm, alignItems: "center" }}>
          <Title style={{ textAlign: "center" }}>Tap to Pay on iPhone</Title>
          <Body style={{ textAlign: "center" }}>
            Accept contactless payments on your iPhone.
          </Body>
          <Body soft style={{ textAlign: "center" }}>
            Tap to Pay on iPhone is now available with Atmos. That means you can
            accept all types of in-person, contactless payments — from physical
            debit and credit cards to Apple Pay and other digital wallets. Right
            there on your iPhone.
          </Body>
        </View>

        <TapToPayDisclaimer />
      </ScrollView>

      <View style={styles.actions}>
        <Button onPress={onLearnMore}>Enable now</Button>
        <Button variant="outline" onPress={onDismiss}>
          Not now
        </Button>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  body: {
    flexGrow: 1,
    justifyContent: "center",
    padding: space.xl,
    gap: space.xl,
  },
  // Apple's photo is on white, so it sits in its own rounded panel.
  hero: {
    width: "100%",
    aspectRatio: 1080 / 880,
    borderRadius: radius.md,
    backgroundColor: "#fff",
  },
  actions: {
    padding: space.lg,
    paddingBottom: space.xl,
    gap: space.sm,
    borderTopWidth: stroke.hard,
    borderTopColor: colors.border,
  },
});
