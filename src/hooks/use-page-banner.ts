"use client";

import { api } from "~/trpc/react";
import { buildMediaUrl } from "~/lib/media-url";
import { PAGE_BANNERS, type BannerPage } from "~/lib/page-banners";

/**
 * The photo a site page's hero should show: `preferred` when the page has one
 * (e.g. the next gig's wide poster), else the banner set in admin Settings,
 * else the page's stock photo. Undefined until the setting has loaded, so the
 * stock photo never flashes first; pages prefetch it on the server to skip
 * that wait.
 */
export function usePageBanner(
  page: BannerPage,
  preferred?: string | null,
): string | undefined {
  const banners = api.settings.pageBanners.useQuery(undefined, {
    staleTime: 5 * 60_000,
  });
  if (preferred) return preferred;
  if (!banners.data) return undefined;
  const fileId = banners.data[page];
  return fileId ? buildMediaUrl(fileId) : PAGE_BANNERS[page].fallback;
}
