"use client";

import { usePathname } from "next/navigation";
import { ThemeProvider as NextThemesProvider } from "next-themes";

import { isThemedPath } from "~/lib/theme-surfaces";

/**
 * The one theme provider. Dark by default; Light and System are chosen in the
 * user menu. Routes that aren't themed (see `isThemedPath`) are forced dark,
 * so the `dark` class on <html> always matches what the page draws.
 */
export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();

  return (
    <NextThemesProvider
      attribute="class"
      defaultTheme="dark"
      enableSystem
      disableTransitionOnChange
      forcedTheme={isThemedPath(pathname) ? undefined : "dark"}
    >
      {children}
    </NextThemesProvider>
  );
}
