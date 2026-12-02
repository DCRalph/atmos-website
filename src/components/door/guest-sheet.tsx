"use client";

import { useState } from "react";
import { Minus, Plus } from "lucide-react";

import { api } from "~/trpc/react";
import { Button } from "~/components/site/ui";
import type { DoorGuest } from "~/components/door/door-state";
import { Caption, Sheet, SheetLink, fieldClass } from "~/components/door/ui";
import { cn } from "~/lib/utils";

/**
 * Add a name to the guest list, or change one.
 *
 * Name first with the keyboard up, then who they are with and how many they
 * can bring. "Add and check in" is there because the usual reason to add a
 * name at the door is that the person is standing in front of you.
 */
export function GuestSheet({
  eventId,
  guest,
  onClose,
}: {
  eventId: string;
  /** Editing this guest; adding a new one when absent. */
  guest?: DoorGuest;
  onClose: () => void;
}) {
  const [name, setName] = useState(guest?.name ?? "");
  const [note, setNote] = useState(guest?.note ?? "");
  const [plusOnes, setPlusOnes] = useState(guest?.plusOnes ?? 0);
  // Remove asks twice, on the button itself, since a sheet has no alert.
  const [confirmRemove, setConfirmRemove] = useState(false);
  const utils = api.useUtils();

  const done = () => {
    void utils.door.guestList.invalidate({ eventId });
    void utils.door.summary.invalidate({ eventId });
    onClose();
  };

  const checkIn = api.door.checkInGuest.useMutation({ onSettled: done });
  const add = api.door.addGuest.useMutation();
  const update = api.door.updateGuest.useMutation({ onSuccess: done });
  const remove = api.door.removeGuest.useMutation({ onSuccess: done });

  const error = add.error ?? update.error ?? remove.error;
  const pending = add.isPending || update.isPending || checkIn.isPending;
  const valid = name.trim().length > 0;

  const save = (andCheckIn: boolean) => {
    if (!valid) return;
    const fields = { eventId, name: name.trim(), note: note.trim(), plusOnes };
    if (guest) {
      update.mutate({ ...fields, guestId: guest.id });
      return;
    }
    add.mutate(fields, {
      onSuccess: (created) => {
        if (andCheckIn) {
          checkIn.mutate({ eventId, guestId: created.id, arrived: true });
        } else {
          done();
        }
      },
    });
  };

  return (
    <Sheet label={guest ? "Edit guest" : "Add a guest"} onClose={onClose}>
      <form
        className="space-y-3 p-4"
        onSubmit={(event) => {
          event.preventDefault();
          save(!guest);
        }}
      >
        <div className="mb-2 flex items-center justify-between">
          <p className="t-display text-[17px]">
            {guest ? "Edit guest" : "Add a guest"}
          </p>
          <SheetLink onClick={onClose}>Cancel</SheetLink>
        </div>

        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          autoFocus={!guest}
          placeholder="Name"
          autoComplete="off"
          autoCapitalize="words"
          className={cn(fieldClass, "h-13 border-white/20 text-[17px]")}
        />
        <input
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder="With (artist, promoter, venue)"
          autoComplete="off"
          autoCapitalize="words"
          className={cn(fieldClass, "h-13 border-white/20 text-[17px]")}
        />

        <div className="flex items-center gap-3 py-2">
          <div className="min-w-0 flex-1">
            <p className="t-label text-[11px]">Plus-ones</p>
            <Caption>How many people they can bring.</Caption>
          </div>
          <Step
            label="One fewer"
            disabled={plusOnes === 0}
            onClick={() => setPlusOnes(plusOnes - 1)}
          >
            <Minus className="size-[18px]" strokeWidth={2.75} aria-hidden />
          </Step>
          <span className="t-display min-w-[30px] text-center text-[22px] tabular-nums">
            {plusOnes}
          </span>
          <Step
            label="One more"
            disabled={plusOnes >= 20}
            onClick={() => setPlusOnes(plusOnes + 1)}
          >
            <Plus className="size-[18px]" strokeWidth={2.75} aria-hidden />
          </Step>
        </div>

        {error ? (
          <Caption className="text-danger">{error.message}</Caption>
        ) : null}

        <div className="flex gap-2 pt-2">
          {guest ? (
            <>
              <Button
                variant="outline"
                className="flex-1"
                disabled={remove.isPending}
                onClick={() => {
                  if (!confirmRemove) {
                    setConfirmRemove(true);
                    return;
                  }
                  remove.mutate({ eventId, guestId: guest.id });
                }}
              >
                {remove.isPending
                  ? "Removing…"
                  : confirmRemove
                    ? `Remove ${guest.name}?`
                    : "Remove"}
              </Button>
              <Button
                type="submit"
                className="flex-1"
                disabled={!valid || pending}
              >
                {pending ? "Saving…" : "Save"}
              </Button>
            </>
          ) : (
            <>
              <Button
                variant="outline"
                className="flex-1"
                disabled={!valid || pending}
                onClick={() => save(false)}
              >
                Add
              </Button>
              <Button
                type="submit"
                className="flex-1"
                disabled={!valid || pending}
              >
                {pending ? "Adding…" : "Add and check in"}
              </Button>
            </>
          )}
        </div>
      </form>
    </Sheet>
  );
}

function Step({
  label,
  disabled,
  onClick,
  children,
}: {
  label: string;
  disabled: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      disabled={disabled}
      onClick={onClick}
      className="grid size-11 place-items-center rounded-full border-2 border-white/20 disabled:opacity-35"
    >
      {children}
    </button>
  );
}
