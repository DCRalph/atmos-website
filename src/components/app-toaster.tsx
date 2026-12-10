"use client";

import { usePathname } from "next/navigation";
import { useTheme } from "next-themes";
import { CircleAlert, CircleCheck, Info, TriangleAlert } from "lucide-react";
import { Toaster } from "sonner";

import { isThemedPath } from "~/lib/theme-surfaces";

const icons = {
  success: <CircleCheck className="text-success size-4" />,
  error: <CircleAlert className="text-danger size-4" />,
  warning: <TriangleAlert className="text-warning size-4" />,
  info: <Info className="text-info size-4" />,
};

/**
 * The app's one toaster. On themed surfaces it follows the theme and is a
 * floating panel (solid popover, style guide 03b); on the dark-only site it keeps the site's dark glass,
 * since toasts there land on top of buying and paying.
 */
export function AppToaster() {
  const pathname = usePathname();
  const { resolvedTheme } = useTheme();
  const themed = isThemedPath(pathname);

  return (
    <Toaster
      theme={themed && resolvedTheme === "light" ? "light" : "dark"}
      position="bottom-right"
      icons={icons}
      toastOptions={{
        classNames: themed
          ? {
              toast:
                "bg-popover! bg-sheen! shadow-float! text-popover-foreground! rounded-xl! border!",
              description: "text-muted-foreground!",
            }
          : {
              toast:
                "bg-black! text-white! border-white/14! rounded-2xl! border!",
            },
      }}
    />
  );
}
