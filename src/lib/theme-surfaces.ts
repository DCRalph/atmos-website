/**
 * Which routes follow the user's theme choice (style guide 02 and 06).
 *
 * Work tools (admin, event analytics, share links) and the user dashboard
 * offer Light, Dark and System. Everything else (the public site, tickets,
 * auth, the door scanner, live screens, documents) is dark only, so the theme
 * provider forces dark there whatever the user picked. The dev-only component
 * gallery follows the theme too, so primitives can be checked in both.
 */
const THEMED_PREFIXES = [
  "/admin",
  "/organiser",
  "/share",
  "/dashboard",
  "/ui-test/components",
];

export function isThemedPath(pathname: string | null): boolean {
  if (!pathname) return false;
  // Live screens sit under /admin and /organiser but are left up on black.
  if (/\/live\/?$/.test(pathname)) return false;
  return THEMED_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`),
  );
}
