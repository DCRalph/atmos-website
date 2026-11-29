"use client";

import { toast } from "sonner";
import { api } from "~/trpc/react";
import { Skeleton } from "~/components/ui/skeleton";
import { ImageUploadField } from "~/components/uploads/image-upload-field";
import { BANNER_PAGES, PAGE_BANNERS } from "~/lib/page-banners";

/**
 * The hero photos at the top of the gigs, crew and equipment pages. Each saves
 * as soon as it's uploaded or removed.
 */
export function PageBannerSettings() {
  const utils = api.useUtils();
  const banners = api.settings.pageBanners.useQuery();
  const setBanner = api.settings.setPageBanner.useMutation({
    onSuccess: () => utils.settings.pageBanners.invalidate(),
    onError: (error) => toast.error(error.message),
  });

  return (
    <div className="max-w-4xl space-y-6 rounded-lg border p-5">
      <div>
        <h2 className="text-xl font-semibold">Page banners</h2>
        <p className="text-muted-foreground text-sm">
          The photo across the top of each page. Changes go live straight away.
        </p>
      </div>
      <div className="grid gap-6 md:grid-cols-3">
        {BANNER_PAGES.map((page) =>
          banners.data ? (
            <ImageUploadField
              key={page}
              preset="pageBanner"
              context={{ page }}
              label={PAGE_BANNERS[page].label}
              helperText={PAGE_BANNERS[page].help}
              value={banners.data[page]}
              disabled={setBanner.isPending}
              onChange={(fileUploadId) =>
                setBanner.mutate({ page, fileUploadId })
              }
            />
          ) : (
            <Skeleton key={page} className="aspect-video w-full" />
          ),
        )}
      </div>
    </div>
  );
}
