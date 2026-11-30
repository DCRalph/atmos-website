import * as React from "react";
import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";

import { cn } from "~/lib/utils";

// Flat (ghost) buttons rest flat and lift into a raised glass chip under the
// pointer: hairline border, glass shadow, the --accent-hover fill. Sidebar
// links behave the same. Changes ease over 200ms, not under reduced motion.
const buttonVariants = cva(
  "inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-md text-sm font-medium transition-all duration-200 motion-reduce:transition-none disabled:pointer-events-none disabled:opacity-50 [&_svg]:pointer-events-none [&_svg:not([class*='size-'])]:size-4 shrink-0 [&_svg]:shrink-0 outline-none focus-visible:border-ring focus-visible:ring-ring/50 focus-visible:ring-[3px] aria-invalid:ring-destructive/30 aria-invalid:border-destructive",
  {
    variants: {
      variant: {
        default:
          "bg-primary bg-sheen-fill text-primary-foreground shadow-glass hover:bg-primary/90",
        destructive:
          "bg-danger-solid bg-sheen-fill text-white shadow-glass hover:bg-danger-solid/90 focus-visible:ring-destructive/30",
        outline:
          "border border-input bg-background bg-sheen shadow-glass-sm hover:bg-none hover:bg-accent hover:text-accent-foreground",
        secondary:
          "bg-secondary bg-sheen text-secondary-foreground shadow-glass-sm hover:bg-none hover:bg-secondary/80",
        ghost:
          "border border-transparent hover:border-border hover:bg-accent-hover hover:text-accent-foreground hover:shadow-glass",
        link: "text-primary underline-offset-4 hover:underline",
      },
      size: {
        default: "h-9 px-4 py-2 has-[>svg]:px-3",
        sm: "h-8 rounded-md gap-1.5 px-3 has-[>svg]:px-2.5",
        lg: "h-10 rounded-md px-6 has-[>svg]:px-4",
        icon: "size-9",
        "icon-sm": "size-8",
        "icon-lg": "size-10",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  },
);

function Button({
  className,
  variant,
  size,
  asChild = false,
  ...props
}: React.ComponentProps<"button"> &
  VariantProps<typeof buttonVariants> & {
    asChild?: boolean;
  }) {
  const Comp = asChild ? Slot : "button";

  return (
    <Comp
      data-slot="button"
      className={cn(buttonVariants({ variant, size, className }))}
      {...props}
    />
  );
}

export { Button, buttonVariants };
