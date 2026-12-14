"use client";

import { DataTableProvider as WmgxDataTableProvider } from "@wmgx/data-table";
import { formatDistanceToNow } from "date-fns";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { ReactNode } from "react";
import { toast } from "sonner";

import { badgeVariants } from "~/components/ui/badge";
import { buttonVariants } from "~/components/ui/button";
import { checkboxClass } from "~/components/ui/checkbox";
import { fieldClass } from "~/components/ui/field";
import { formatDate, formatDateTime } from "~/lib/date-utils";
import { cn } from "~/lib/utils";

/**
 * Wires `@wmgx/data-table` into the app once, in the root layout: client-side
 * row links, sonner toasts, NZ money and the shared date formatters, and the
 * style guide's glass tiers for every part of the table.
 */
export function DataTableProvider({ children }: { children: ReactNode }) {
  const router = useRouter();
  return (
    <WmgxDataTableProvider
      link={Link}
      navigate={(href) => router.push(href)}
      notify={(kind, message) => toast[kind](message)}
      locale="en-NZ"
      currency="NZD"
      formatDate={(date, format) =>
        format === "relative"
          ? formatDistanceToNow(date, { addSuffix: true })
          : format === "datetime"
            ? formatDateTime(date)
            : formatDate(date, "short")
      }
      cn={cn}
      theme={{
        button: buttonVariants,
        badge: (variant) => badgeVariants({ variant }),
        card: "border-border bg-card bg-sheen shadow-glass-panel rounded-lg border",
        floating:
          "bg-popover bg-sheen text-popover-foreground shadow-float rounded-md border",
        menuItem: "hover:glass-hover focus:glass-hover",
        checkbox: checkboxClass,
        input: fieldClass,
        trueIcon: "text-success",
      }}
    >
      {children}
    </WmgxDataTableProvider>
  );
}
