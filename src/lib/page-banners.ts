/** Site pages whose hero photo admins can swap from Settings. */
export const BANNER_PAGES = ["gigs", "crew", "equipment"] as const;
export type BannerPage = (typeof BANNER_PAGES)[number];

/**
 * Each page's banner: the key-value store key holding the chosen
 * `file_upload` id, and the stock photo shown when none is set.
 */
export const PAGE_BANNERS = {
  gigs: {
    label: "Gigs",
    key: "site.banner.gigs",
    fallback: "/home/atmos-46.jpg",
    help: "Shown when the next gig has no wide poster. Remove it to go back to the default photo.",
  },
  crew: {
    label: "Crew",
    key: "site.banner.crew",
    fallback: "/home/atmos-2.jpg",
    help: "Remove it to go back to the default photo.",
  },
  equipment: {
    label: "Equipment",
    key: "site.banner.equipment",
    fallback: "/home/atmos-17.jpg",
    help: "Remove it to go back to the default photo.",
  },
} as const satisfies Record<
  BannerPage,
  { label: string; key: string; fallback: string; help: string }
>;
