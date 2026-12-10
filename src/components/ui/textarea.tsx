import * as React from "react";

import { fieldClass } from "~/components/ui/field";
import { cn } from "~/lib/utils";

function Textarea({ className, ...props }: React.ComponentProps<"textarea">) {
  return (
    <textarea
      data-slot="textarea"
      className={cn(
        fieldClass,
        "flex field-sizing-content min-h-16 w-full px-3 py-2 text-base md:text-sm",
        className,
      )}
      {...props}
    />
  );
}

export { Textarea };
