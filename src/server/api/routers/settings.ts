import { z } from "zod";
import {
  createTRPCRouter,
  adminProcedure,
  publicProcedure,
} from "~/server/api/trpc";
import {
  BANNER_PAGES,
  PAGE_BANNERS,
  type BannerPage,
} from "~/lib/page-banners";

export const settingsRouter = createTRPCRouter({
  getAll: adminProcedure.query(async ({ ctx }) => {
    return ctx.db.keyValueStore.findMany({
      orderBy: { key: "asc" },
    });
  }),

  getByKey: adminProcedure
    .input(z.object({ key: z.string() }))
    .query(async ({ ctx, input }) => {
      return ctx.db.keyValueStore.findUnique({
        where: { key: input.key },
      });
    }),

  upsert: adminProcedure
    .input(
      z.object({
        key: z.string().min(1),
        value: z.string(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      return ctx.db.keyValueStore.upsert({
        where: { key: input.key },
        update: { value: input.value },
        create: { key: input.key, value: input.value },
      });
    }),

  /** The `file_upload` id each site page's banner uses, or null for its stock photo. */
  pageBanners: publicProcedure.query(async ({ ctx }) => {
    const rows = await ctx.db.keyValueStore.findMany({
      where: {
        key: { in: BANNER_PAGES.map((page) => PAGE_BANNERS[page].key) },
      },
    });
    const byKey = new Map(rows.map((row) => [row.key, row.value]));
    const banner = (page: BannerPage) =>
      byKey.get(PAGE_BANNERS[page].key) ?? null;
    return {
      gigs: banner("gigs"),
      crew: banner("crew"),
      equipment: banner("equipment"),
    } satisfies Record<BannerPage, string | null>;
  }),

  /** Sets a site page's banner, or with null goes back to its stock photo. */
  setPageBanner: adminProcedure
    .input(
      z.object({
        page: z.enum(BANNER_PAGES),
        fileUploadId: z.string().min(1).nullable(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const key = PAGE_BANNERS[input.page].key;
      if (input.fileUploadId === null) {
        await ctx.db.keyValueStore.deleteMany({ where: { key } });
        return;
      }
      await ctx.db.keyValueStore.upsert({
        where: { key },
        update: { value: input.fileUploadId },
        create: { key, value: input.fileUploadId },
      });
    }),

  delete: adminProcedure
    .input(z.object({ key: z.string() }))
    .mutation(async ({ ctx, input }) => {
      return ctx.db.keyValueStore.delete({
        where: { key: input.key },
      });
    }),
});
