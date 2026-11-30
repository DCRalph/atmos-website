import { Loader } from "lucide-react";

import { cn } from "~/lib/utils";

/**
 * Work in progress, drawn still. Replaces `Loader2 animate-spin`: nothing in
 * the app loops (style guide 01), so the button's label and disabled state
 * carry the wait and this glyph just marks it.
 */
export function Pending({ className }: { className?: string }) {
  return (
    <Loader
      role="status"
      aria-label="Loading"
      className={cn("size-4 shrink-0 opacity-70", className)}
    />
  );
}
