"use client";

import * as React from "react";
import * as CheckboxPrimitive from "@radix-ui/react-checkbox";
import { CheckIcon, MinusIcon } from "lucide-react";

import { cn } from "~/lib/utils";

/**
 * The checkbox's box: recessed, lit lime when checked. Shared with the data
 * table's own checkboxes through its provider theme. The `after:` inset
 * grows the hit area: a 16px box is fine under a cursor, too small under a thumb.
 */
export const checkboxClass =
  "border-input bg-field shadow-recess data-[state=checked]:border-admin-accent data-[state=checked]:bg-admin-accent data-[state=checked]:bg-sheen-fill data-[state=checked]:text-admin-accent-ink data-[state=checked]:shadow-glass-sm data-[state=indeterminate]:border-admin-accent data-[state=indeterminate]:bg-admin-accent data-[state=indeterminate]:text-admin-accent-ink focus-visible:border-ring focus-visible:ring-ring/50 aria-invalid:ring-destructive/30 aria-invalid:border-destructive relative size-4 shrink-0 rounded-[4px] border transition-shadow outline-none focus-visible:ring-[3px] disabled:cursor-not-allowed disabled:opacity-50 after:absolute after:-inset-2 lg:after:hidden";

function Checkbox({
  className,
  ...props
}: React.ComponentProps<typeof CheckboxPrimitive.Root>) {
  return (
    <CheckboxPrimitive.Root
      data-slot="checkbox"
      className={cn("peer group", checkboxClass, className)}
      {...props}
    >
      <CheckboxPrimitive.Indicator
        data-slot="checkbox-indicator"
        className="grid place-content-center text-current transition-none"
      >
        {/* Some picked, not all: a minus rather than a tick. */}
        <CheckIcon className="size-3.5 group-data-[state=indeterminate]:hidden" />
        <MinusIcon className="hidden size-3.5 group-data-[state=indeterminate]:block" />
      </CheckboxPrimitive.Indicator>
    </CheckboxPrimitive.Root>
  );
}

export { Checkbox };
