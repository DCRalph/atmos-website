"use client";

import { useState } from "react";
import { toast } from "sonner";
import { api } from "~/trpc/react";
import { useDebouncedValue } from "~/hooks/use-debounced-value";
import { Button } from "~/components/ui/button";
import { Checkbox } from "~/components/ui/checkbox";
import { Input } from "~/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "~/components/ui/dialog";

export type TaggedArtist = {
  id: string;
  handle: string;
  displayName: string;
  isPublished: boolean;
  avatarFileId: string | null;
};

/** Everyone on a gig's run sheet, once each: the artists offered first for tagging. */
export function lineUpArtists(
  scheduleItems: readonly { artists: { artistProfile: TaggedArtist }[] }[],
): TaggedArtist[] {
  const byId = new Map<string, TaggedArtist>();
  for (const row of scheduleItems) {
    for (const { artistProfile } of row.artists) {
      byId.set(artistProfile.id, artistProfile);
    }
  }
  return [...byId.values()];
}

type TaggableMedia = {
  id: string;
  artists: { artistProfile: TaggedArtist }[];
  people: { name: string }[];
};

/** One row in the dialog: an artist profile, or someone tagged by name only. */
type Row =
  | { kind: "artist"; key: string; label: string; artist: TaggedArtist }
  | { kind: "person"; key: string; label: string; name: string };

const artistRow = (artist: TaggedArtist): Row => ({
  kind: "artist",
  key: `artist:${artist.id}`,
  label: artist.displayName,
  artist,
});
const personRow = (name: string): Row => ({
  kind: "person",
  key: `person:${name}`,
  label: name,
  name,
});

/**
 * Tags people on every media row given: artist profiles, or anyone else by
 * name. Each box shows whether all, some or none of them have the tag, and a
 * click tags or untags them all. The gig's lineup and names already used on
 * the gig come first; search finds other artists or adds a new name. Saves
 * per click.
 */
export function TagDialog({
  media,
  lineUp,
  gigPeople,
  onClose,
}: {
  /** Null closes the dialog. Pass live rows so the boxes follow each save. */
  media: TaggableMedia[] | null;
  lineUp: TaggedArtist[];
  /** Names tagged anywhere on this gig, offered for reuse. */
  gigPeople: string[];
  onClose: () => void;
}) {
  return (
    <Dialog open={media !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-md">
        {media && (
          <TagForm
            media={media}
            lineUp={lineUp}
            gigPeople={gigPeople}
            onClose={onClose}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

function TagForm({
  media,
  lineUp,
  gigPeople,
  onClose,
}: {
  media: TaggableMedia[];
  lineUp: TaggedArtist[];
  gigPeople: string[];
  onClose: () => void;
}) {
  // Picked this session, kept listed after their tag goes.
  const [picked, setPicked] = useState<Row[]>([]);
  const [query, setQuery] = useState("");
  const search = useDebouncedValue(query).trim();
  const results = api.artistProfiles.listAll.useQuery(
    { search },
    { enabled: search.length > 0 },
  );
  const utils = api.useUtils();
  // Both gallery editors read `getForEditor`. Staying pending until it has
  // refetched keeps the boxes locked, so a quick second click can't act on
  // stale rows.
  const mutation = {
    onSuccess: () => utils.gigs.getForEditor.invalidate(),
    onError: (error: { message: string }) => toast.error(error.message),
  };
  const setArtist = api.gigs.setMediaArtist.useMutation(mutation);
  const setPerson = api.gigs.setMediaPerson.useMutation(mutation);
  const pending = setArtist.isPending || setPerson.isPending;

  const rows = new Map<string, Row>();
  for (const row of [
    ...lineUp.map(artistRow),
    ...media.flatMap((m) => m.artists.map((a) => artistRow(a.artistProfile))),
    ...gigPeople.map(personRow),
    ...media.flatMap((m) => m.people.map((p) => personRow(p.name))),
    ...picked,
  ]) {
    rows.set(row.key, row);
  }
  const has = (m: TaggableMedia, row: Row) =>
    row.kind === "artist"
      ? m.artists.some((a) => a.artistProfile.id === row.artist.id)
      : m.people.some((p) => p.name === row.name);
  const tag = (row: Row, tagged: boolean) => {
    const mediaIds = media.map((m) => m.id);
    if (row.kind === "artist") {
      setArtist.mutate({ mediaIds, artistProfileId: row.artist.id, tagged });
    } else {
      setPerson.mutate({ mediaIds, name: row.name, tagged });
    }
  };
  const name = query.trim();
  const canAddName = name.length > 0 && !rows.has(`person:${name}`);
  const pick = (row: Row) => {
    setPicked((prev) => [...prev, row]);
    setQuery("");
    tag(row, true);
  };

  const count = media.length === 1 ? "this photo" : `${media.length} photos`;
  const matches = (results.data ?? [])
    .filter((profile) => !rows.has(`artist:${profile.id}`))
    .slice(0, 5);

  return (
    <div className="flex flex-col gap-4">
      <DialogHeader>
        <DialogTitle>Tag people</DialogTitle>
        <DialogDescription>
          On {count}. Tagged people are named on the gig page, and artists link
          to their page.
        </DialogDescription>
      </DialogHeader>
      <div className="space-y-1">
        {[...rows.values()].map((row) => {
          const n = media.filter((m) => has(m, row)).length;
          const all = n === media.length;
          return (
            <label
              key={row.key}
              className="hover:bg-accent/40 flex cursor-pointer items-center gap-3 rounded-md px-2 py-2"
            >
              <Checkbox
                checked={all ? true : n > 0 ? "indeterminate" : false}
                disabled={pending}
                onCheckedChange={() => tag(row, !all)}
              />
              <span className="min-w-0 flex-1 truncate text-sm">
                {row.label}
              </span>
              {n > 0 && !all && (
                <span className="text-muted-foreground text-xs tabular-nums">
                  {n} of {media.length}
                </span>
              )}
              {row.kind === "person" && (
                <span className="text-muted-foreground text-xs">Name only</span>
              )}
            </label>
          );
        })}
        {rows.size === 0 && (
          <p className="text-muted-foreground px-2 text-sm">
            No lineup yet. Search for an artist or type a name below.
          </p>
        )}
      </div>
      <div className="space-y-1">
        <Input
          value={query}
          maxLength={80}
          placeholder="Search artists or type a name…"
          aria-label="Search artists or type a name"
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            // Enter also confirms an input method's composition; not a submit.
            if (e.key !== "Enter" || e.nativeEvent.isComposing) return;
            e.preventDefault();
            if (canAddName && !pending) pick(personRow(name));
          }}
        />
        {matches.map((profile) => (
          <button
            key={profile.id}
            type="button"
            disabled={pending}
            className="hover:bg-accent/40 flex w-full items-center rounded-md px-2 py-2 text-left text-sm disabled:opacity-50"
            onClick={() => pick(artistRow(profile))}
          >
            {profile.displayName}
            <span className="text-muted-foreground ml-2 text-xs">
              @{profile.handle}
            </span>
          </button>
        ))}
        {canAddName && (
          <button
            type="button"
            disabled={pending}
            onClick={() => pick(personRow(name))}
            className="hover:bg-accent/40 flex w-full items-center rounded-md px-2 py-2 text-left text-sm disabled:opacity-50"
          >
            Tag &ldquo;{name}&rdquo; by name
          </button>
        )}
      </div>
      <DialogFooter>
        <Button type="button" onClick={onClose}>
          Done
        </Button>
      </DialogFooter>
    </div>
  );
}
