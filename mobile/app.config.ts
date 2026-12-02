import { readFileSync } from "node:fs";

import type { ExpoConfig } from "expo/config";

/**
 * The version, from one place.
 *
 * Read out of package.json rather than written here as well, because two copies
 * of a version number are two copies that disagree the first time somebody bumps
 * only one of them. Read with `fs` rather than imported so the config does not
 * depend on `resolveJsonModule` being on wherever Expo loads it from.
 *
 * `APP_VERSION` overrides it for a one-off build without a commit.
 */
const pkg = JSON.parse(
  readFileSync(new URL("./package.json", import.meta.url), "utf8"),
) as { version: string };

/**
 * Atmos app config.
 *
 * `scheme` is what better-auth's OAuth callback and the ticket deep links come
 * back to, so it has to match the value added to `trustedOrigins` on the server
 * and the associated-domains entry below.
 */
const config: ExpoConfig = {
  name: "Atmos",
  slug: "atmos",
  version: process.env.APP_VERSION ?? pkg.version,
  orientation: "portrait",
  scheme: "atmos",
  userInterfaceStyle: "dark",
  icon: "./assets/icon.png",
  ios: {
    bundleIdentifier: "nz.co.atmosmedia.app",
    /**
     * The team the widget extension is signed by.
     *
     * Here rather than only in `scripts/build-ipa.sh` because the extension is
     * a second target, and a target with no team is a target Xcode cannot pick
     * a profile for — an archive fails on the widget rather than on the app,
     * which reads as a signing bug in something nobody touched.
     */
    appleTeamId: "QB4T85D6S2",
    // App Store Connect rejects a build whose number it has already seen, so
    // this has to go up on every upload of the same version.
    buildNumber: process.env.BUILD_NUMBER ?? "1",
    // No iPad can do Tap to Pay, and the door screens are laid out for a phone
    // held one-handed in the dark.
    supportsTablet: false,
    // Lets the existing emailed ticket links
    // (https://atmosmedia.co.nz/tickets/...) open the app instead of Safari
    // when it is installed, and lets iOS offer a saved atmosmedia.co.nz
    // password on the sign-in screen instead of making somebody type it.
    //
    // Both only work if the site serves
    // `/.well-known/apple-app-site-association` — see the route handler of that
    // name in the website. Claiming a domain that 404s is silently inert.
    associatedDomains: [
      "applinks:atmosmedia.co.nz",
      "webcredentials:atmosmedia.co.nz",
    ],
    /**
     * Tap to Pay, and push. Both entitlements differ between a build installed
     * straight to a device and one going to the App Store, so both follow the
     * environment rather than being hardcoded. `scripts/build-ipa.sh` sets the
     * store values; the defaults here are the device ones.
     *
     * Apple granted Tap to Pay for **development only**. An App Store profile
     * is issued without the capability, and exporting an archive that claims it
     * fails outright — so a store build has to ship without it. The Stripe SDK
     * then reports Tap to Pay as unavailable, which the sell sheet already
     * handles as a first-class state.
     *
     * `aps-environment` is the mirror image: a development profile only carries
     * the development value, so hardcoding production breaks the device builds,
     * while a store build needs production or it registers tokens the server
     * can never push to.
     *
     * See `docs/ticketing/TAP-TO-PAY.md`.
     */
    entitlements: {
      ...(process.env.TAP_TO_PAY === "0"
        ? {}
        : { "com.apple.developer.proximity-reader.payment.acceptance": true }),
      "com.apple.security.application-groups": ["group.nz.co.atmosmedia.app"],
      "aps-environment": process.env.APS_ENVIRONMENT ?? "development",
    },
    /**
     * Note what is deliberately *absent* here: `UIRequiredDeviceCapabilities`
     * with `iphone-ipad-minimum-performance-a12`, and a raised deployment
     * target.
     *
     * Apple's App Review checklist rows 1.2 and 1.3 ask for both, but each is
     * conditional on Tap to Pay being the app's *primary* payment method. It is
     * not: this is a consumer ticketing app whose primary payment method is
     * Stripe checkout on the web, and Tap to Pay is internal box-office tooling
     * for Atmos door staff. Requiring an A12 would lock a punter with an
     * iPhone 8 out of their own ticket over a staff feature they cannot see.
     *
     * The device floor is enforced where it belongs instead — at runtime, in
     * `src/lib/tap-to-pay.tsx`, which reports an unsupported handset or an
     * out-of-date iOS as its own first-class state (checklist rows 1.1, 1.4).
     */
    infoPlist: {
      NSCameraUsageDescription:
        "Atmos uses the camera to scan tickets at the door.",
      // Checklist 1.7 — Face ID unlocks a handset that is already signed in, so
      // door staff are not typing a password at a door in the dark.
      NSFaceIDUsageDescription:
        "Atmos uses Face ID to unlock this handset for door mode and your tickets.",
      ITSAppUsesNonExemptEncryption: false,
      /**
       * Which commit this binary is.
       *
       * A build number says which build; it does not say what is in it. With
       * this, a TestFlight build that misbehaves can be traced back to a commit
       * without keeping a spreadsheet. Written by `scripts/build-ipa.sh`;
       * "dev" for anything built off a laptop by hand.
       */
      ATMOSGitCommit: process.env.GIT_COMMIT ?? "dev",
      /**
       * Tonight's run sheet, on the lock screen. Without this iOS refuses the
       * `Activity.request` outright, and the failure is a thrown error in the
       * app rather than anything visible on the handset.
       */
      NSSupportsLiveActivities: true,
    },
  },
  android: {
    package: "nz.co.atmosmedia.app",
    adaptiveIcon: {
      foregroundImage: "./assets/android-icon-foreground.png",
      // Android 13+ tints this to the user's wallpaper palette, so it has to
      // be a flat silhouette rather than the full artwork.
      monochromeImage: "./assets/android-icon-monochrome.png",
      backgroundColor: "#000000",
    },
  },
  plugins: [
    "expo-router",
    /**
     * The door's sounds only play short files in the foreground. Listed so its
     * defaults are switched off: left alone it adds a microphone permission
     * and background audio, neither of which the app uses and both of which
     * App Review asks about.
     */
    [
      "expo-audio",
      {
        microphonePermission: false,
        recordAudioAndroid: false,
        enableBackgroundPlayback: false,
      },
    ],
    /**
     * The UIScene life cycle. Without it an iOS 27 SDK build dies on launch on
     * iOS 27 — see the plugin for why the SDK 57 template does not do this.
     */
    "./plugins/with-scene-lifecycle",
    /**
     * The Live Activity's widget extension. A second binary inside the app,
     * with its own target and bundle identifier, which `expo prebuild` has no
     * way to produce on its own — so the plugin writes one into the generated
     * project from the sources in `widget/`.
     */
    "./plugins/with-run-sheet-widget",
    "./plugins/with-share-extension",
    [
      "expo-image-picker",
      {
        photosPermission:
          "Attach task proof or share a chat screenshot with the team.",
        cameraPermission: "Atmos uses the camera to scan tickets at the door.",
        microphonePermission: false,
      },
    ],
    /**
     * Sign in with Apple. Adds the `com.apple.developer.applesignin`
     * entitlement, which App Store Guideline 4.8 requires because the sign-in
     * screen also offers Google.
     *
     * The capability has to be switched on for this bundle identifier in the
     * Apple Developer portal and the provisioning profiles regenerated, or the
     * archive fails to sign against an entitlement the profile does not carry.
     *
     * `APPLE_SIGNIN=0` drops it, same shape as `TAP_TO_PAY=0`: a personal
     * device build signed against a cached profile that predates the
     * capability can still ship without it — the Apple button then fails with
     * the in-app error rather than the build failing to sign. Never set it
     * for a store build; `scripts/build-ipa.sh` fails if the entitlement is
     * absent there.
     */
    ...(process.env.APPLE_SIGNIN === "0" ? [] : ["expo-apple-authentication"]),
    [
      "expo-splash-screen",
      {
        image: "./assets/splash-icon.png",
        // In points. The default of 100 left the wordmark a sliver. Must match
        // `SPLASH_IMAGE_WIDTH` in `src/components/launch-reveal.tsx`, which
        // redraws this frame in JS and animates out of it.
        imageWidth: 300,
        resizeMode: "contain",
        backgroundColor: "#000000",
      },
    ],
    "expo-secure-store",
    "expo-web-browser",
    /**
     * The site's type, embedded at build time so text never renders in the
     * system font first. Static cuts of the site's variable fonts, made by
     * `scripts/build-fonts.py`.
     */
    [
      "expo-font",
      {
        fonts: [
          "./assets/fonts/AtmosHeading-Black.ttf",
          "./assets/fonts/AtmosDisplay-Bold.ttf",
          "./assets/fonts/AtmosDisplay-Heavy.ttf",
          "./assets/fonts/AtmosBody-Regular.ttf",
          "./assets/fonts/AtmosBody-SemiBold.ttf",
        ],
      },
    ],
    [
      "expo-camera",
      {
        cameraPermission: "Atmos uses the camera to scan tickets at the door.",
      },
    ],
    [
      "expo-notifications",
      {
        // Android draws notification icons as a silhouette, which is exactly
        // what the monochrome adaptive icon already is.
        icon: "./assets/android-icon-monochrome.png",
        color: "#000000",
        /**
         * `UIBackgroundModes: remote-notification`, which is what lets iOS
         * hand the app a silent push while it is in the background.
         *
         * The run sheet sweep sends one on the minute an item changes, and
         * `RunSheetActivitySubscriber` moves the lock screen on with it.
         * Nothing is fetched on that wake-up — the push carries the new state
         * — so this buys a couple of seconds, not a background job.
         *
         * Set here rather than as a raw `infoPlist` entry because this plugin
         * owns the key and overwrites anything written beside it.
         */
        enableBackgroundRemoteNotifications: true,
      },
    ],
    // Tap to Pay. The entitlement itself is requested through Stripe and
    // granted by Apple against the bundle identifier above.
    //
    // The reader is the phone, so none of the Bluetooth or local-network
    // permissions that physical Stripe readers need apply here. They are
    // declared off explicitly rather than left undefined — the plugin reads
    // every one of these and throws on a bare string entry.
    [
      "@stripe/stripe-terminal-react-native",
      {
        bluetoothBackgroundMode: false,
        tapToPayCheck: true,
        locationWhenInUsePermission:
          "Stripe uses your location to process payments at the door.",
        bluetoothPeripheralPermission: false,
        bluetoothAlwaysUsagePermission: false,
        localNetworkUsagePermission: false,
      },
    ],
  ],
  experiments: {
    typedRoutes: true,
  },
  // The EAS account that owns the project and signs the builds.
  owner: "dcralph",
  extra: {
    eas: {
      // Written by hand because `eas init` cannot edit a dynamic config. Not a
      // secret — it is a public project identifier, and the app needs it at
      // runtime to request a push token.
      projectId:
        process.env.EAS_PROJECT_ID ?? "6316ae40-5033-4312-8b72-e3e8daa58464",
    },
  },
  updates: {
    url: "https://u.expo.dev/6316ae40-5033-4312-8b72-e3e8daa58464",
  },
  runtimeVersion: { policy: "appVersion" },
};

export default config;
