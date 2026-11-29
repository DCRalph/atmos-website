import { z } from "zod";

const INSTAGRAM_HANDLE = /^@([A-Za-z0-9._]{1,30})$/;

/**
 * A photo credit as an admin types it: a name and an optional link. Parses to
 * the two `gig_media` columns. A blank name clears both. An `@handle` link becomes
 * that Instagram profile and a bare domain gets `https://`. Shared by the
 * credit procedures and the admin form, so both reject the same input.
 */
export const photoCreditSchema = z
  .object({
    name: z.string().trim().max(80),
    url: z.string().trim(),
  })
  .transform(({ name, url }, ctx) => {
    // A blank name clears the whole credit, link included.
    if (!name) return { creditName: null, creditUrl: null };
    if (!url) return { creditName: name, creditUrl: null };
    const creditUrl = toCreditUrl(url);
    if (!creditUrl || creditUrl.length > 2000) {
      ctx.addIssue({
        code: "custom",
        path: ["url"],
        message: "Enter a link or an @instagram handle",
      });
      return z.NEVER;
    }
    return { creditName: name, creditUrl };
  });

export type PhotoCreditInput = z.input<typeof photoCreditSchema>;

function toCreditUrl(raw: string): string | null {
  const handle = INSTAGRAM_HANDLE.exec(raw)?.[1];
  if (handle) return `https://www.instagram.com/${handle}/`;
  try {
    const url = new URL(/^https?:\/\//i.test(raw) ? raw : `https://${raw}`);
    if (!url.hostname.includes(".")) return null;
    return url.href;
  } catch {
    return null;
  }
}
