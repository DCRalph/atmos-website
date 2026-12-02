import { View } from "react-native";

import { space } from "@/lib/theme";
import { Caption } from "@/components/ui";

/**
 * Apple's full Tap to Pay on iPhone disclaimer, plus the Apple Pay one that
 * any copy naming Apple Pay must carry. Word for word from the Marketing Guide
 * copy blocks (ANZ, Sept 2026), so do not edit it.
 *
 * Shown on the launch splash, and on the Tap to Pay hub, which is where the
 * launch push ("Terms apply.") lands: Apple lets the short disclaimer stand in
 * only where it clicks through to the full one.
 */
export function TapToPayDisclaimer() {
  return (
    <View style={{ gap: space.sm }}>
      <Caption>
        Tap to Pay on iPhone requires a supported payment app and the latest
        version of iOS. Update to the latest version by going to Settings &gt;
        General &gt; Software Update. Some contactless cards may not be accepted
        by your payment app. Transaction limits may apply. Tap to Pay on iPhone
        is not available in all markets. For Tap to Pay on iPhone countries and
        regions, see developer.apple.com/tap-to-pay/regions.
      </Caption>
      <Caption>
        Apple Pay is a service provided by Apple Payments Services LLC, a
        subsidiary of Apple Inc. Neither Apple Inc. nor Apple Payments Services
        LLC is a bank.
      </Caption>
    </View>
  );
}
