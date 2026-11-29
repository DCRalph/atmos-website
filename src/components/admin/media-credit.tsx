"use client";

import { useState } from "react";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { api } from "~/trpc/react";
import { Button } from "~/components/ui/button";
import { Input } from "~/components/ui/input";
import { Label } from "~/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "~/components/ui/dialog";
import { photoCreditSchema, type PhotoCreditInput } from "~/lib/photo-credit";

export const EMPTY_CREDIT: PhotoCreditInput = { name: "", url: "" };

/** The form's first problem with a credit, by field, or none when it saves. */
export function creditErrors(value: PhotoCreditInput) {
  const issues = photoCreditSchema.safeParse(value).error?.issues ?? [];
  const on = (field: keyof PhotoCreditInput) =>
    issues.find((issue) => issue.path[0] === field)?.message;
  return { name: on("name"), url: on("url"), any: issues.length > 0 };
}

/**
 * Name and link inputs for a photo credit, with the most recently used credits
 * as one-click fills. Controlled; the parent owns the value and saving.
 */
export function CreditFields({
  value,
  onChange,
  idPrefix,
}: {
  value: PhotoCreditInput;
  onChange: (value: PhotoCreditInput) => void;
  idPrefix: string;
}) {
  const { data: recent } = api.gigs.recentMediaCredits.useQuery();
  const errors = creditErrors(value);

  return (
    <div className="space-y-3">
      <div className="space-y-1.5">
        <Label htmlFor={`${idPrefix}-name`}>Captured by</Label>
        <Input
          id={`${idPrefix}-name`}
          value={value.name}
          placeholder="Photographer's name"
          aria-invalid={!!errors.name}
          onChange={(e) => onChange({ ...value, name: e.target.value })}
        />
        {errors.name && (
          <p className="text-destructive text-xs">{errors.name}</p>
        )}
      </div>
      <div className="space-y-1.5">
        <Label htmlFor={`${idPrefix}-url`}>Link</Label>
        <Input
          id={`${idPrefix}-url`}
          value={value.url}
          placeholder="@instagram or https://…"
          aria-invalid={!!errors.url}
          onChange={(e) => onChange({ ...value, url: e.target.value })}
        />
        <p
          className={
            errors.url
              ? "text-destructive text-xs"
              : "text-muted-foreground text-xs"
          }
        >
          {errors.url ?? "Optional. An @handle links to their Instagram."}
        </p>
      </div>
      {recent && recent.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {recent.map((credit) => {
            const on =
              credit.name === value.name.trim() &&
              (credit.url ?? "") === value.url.trim();
            return (
              <Button
                key={`${credit.name}\n${credit.url}`}
                type="button"
                size="sm"
                variant={on ? "default" : "secondary"}
                className="h-7 px-2.5 text-xs"
                title={credit.url ?? undefined}
                onClick={() =>
                  onChange({ name: credit.name, url: credit.url ?? "" })
                }
              >
                {credit.name}
              </Button>
            );
          })}
        </div>
      )}
    </div>
  );
}

/**
 * Sets one credit on every media id given. Opened from select mode for many
 * photos, or from a photo's details for one. Starts from `initial`.
 */
export function CreditDialog({
  ids,
  initial,
  onClose,
  onSaved,
}: {
  /** Null closes the dialog. */
  ids: string[] | null;
  initial: PhotoCreditInput;
  onClose: () => void;
  onSaved: () => void;
}) {
  return (
    <Dialog open={ids !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-md">
        {ids && (
          <CreditForm
            ids={ids}
            initial={initial}
            onClose={onClose}
            onSaved={onSaved}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

function CreditForm({
  ids,
  initial,
  onClose,
  onSaved,
}: {
  ids: string[];
  initial: PhotoCreditInput;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [value, setValue] = useState(initial);
  const utils = api.useUtils();
  const setCredit = api.gigs.setMediaCredit.useMutation({
    onSuccess: () => {
      void utils.gigs.recentMediaCredits.invalidate();
      onSaved();
      onClose();
    },
    onError: (error) => toast.error(error.message),
  });
  const count = ids.length === 1 ? "this photo" : `${ids.length} photos`;

  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        setCredit.mutate({ ids, credit: value });
      }}
    >
      <DialogHeader>
        <DialogTitle>Photo credit</DialogTitle>
        <DialogDescription>
          Shown on {count} in the gig page&apos;s viewer. Leave the name blank
          to remove the credit.
        </DialogDescription>
      </DialogHeader>
      <CreditFields value={value} onChange={setValue} idPrefix="credit" />
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onClose}>
          Cancel
        </Button>
        <Button
          type="submit"
          disabled={setCredit.isPending || creditErrors(value).any}
        >
          {setCredit.isPending && <Loader2 className="h-4 w-4 animate-spin" />}
          {value.name.trim() ? `Credit ${count}` : `Remove from ${count}`}
        </Button>
      </DialogFooter>
    </form>
  );
}
