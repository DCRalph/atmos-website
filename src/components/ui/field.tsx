import { Label } from "~/components/ui/label";
import { cn } from "~/lib/utils";

/**
 * A labelled control with its hint, or its error in place of the hint. The
 * one form field for app surfaces; give the control the same `id`.
 */
export function Field({
  id,
  label,
  hint,
  error,
  required,
  className,
  children,
}: {
  id?: string;
  label: React.ReactNode;
  hint?: React.ReactNode;
  error?: React.ReactNode;
  required?: boolean;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <div className={cn("flex flex-col gap-2", className)}>
      <Label htmlFor={id}>
        {label}
        {required ? <span className="text-danger ml-0.5">*</span> : null}
      </Label>
      {children}
      {error ? (
        <p className="text-danger text-xs">{error}</p>
      ) : hint ? (
        <p className="text-muted-foreground text-xs">{hint}</p>
      ) : null}
    </div>
  );
}

/**
 * The recessed well every typed control sits in: Input, Textarea, the Select
 * trigger, SearchableSelect and the Calendar's month and year dropdowns. One
 * string so they can never drift apart (style guide 03b). Add sizing and
 * padding beside it.
 */
export const fieldClass =
  "rounded-md border border-input bg-field shadow-recess transition-[border-color,box-shadow] outline-none placeholder:text-muted-foreground/70 hover:border-foreground/20 focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/20 disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-danger aria-invalid:focus-visible:ring-danger/20";
