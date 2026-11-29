"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import type { SerializedEditorState } from "lexical";
import {
  ExternalLink,
  FileText,
  HeartHandshake,
  Images,
  ListChecks,
  Loader2,
  Trash2,
} from "lucide-react";
import { api } from "~/trpc/react";
import { gigPath, gigSlug } from "~/lib/gig-url";
import { AdminSection } from "~/components/admin/admin-section";
import { GigFlagsField } from "~/components/admin/gig-flags-field";
import { GigStatusBadge } from "~/components/admin/gig-status-badge";
import { GigMediaManager } from "~/components/admin/gig-media-manager";
import {
  lineUpArtists,
  type TaggedArtist,
} from "~/components/admin/media-tags";
import { SaveBar } from "~/components/admin/save-status";
import { SectionNav } from "~/components/admin/section-nav/section-nav";
import { Button } from "~/components/ui/button";
import { Input } from "~/components/ui/input";
import { Label } from "~/components/ui/label";
import { Textarea } from "~/components/ui/textarea";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "~/components/ui/card";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "~/components/ui/alert-dialog";
import { DateTimePicker } from "~/components/ui/datetime-picker";
import { LexicalRichTextEditor } from "~/components/lexical";
import { useTabParam } from "~/hooks/use-tab-param";
import { useUnsavedChangesWarning } from "~/hooks/use-unsaved-changes-warning";
import { useUpload } from "~/hooks/use-upload";
import { GigStatus } from "~Prisma/browser";
import { GigChatPanel } from "./gig-chat-panel";
import { PhotoSignupPanel } from "./photo-signup-panel";
import { GigTasks } from "~/components/admin/tasks/gig-tasks";
import { QuickActionsMenu } from "~/components/admin/wizards/quick-actions-menu";
import { RunSheetField } from "./run-sheet-field";
import { PosterField } from "./poster-field";
import { TagsField } from "./tags-field";
import {
  VenuePicker,
  type PickedVenue,
} from "~/components/admin/venues/venue-picker";
import { DonationsField, dollarText } from "./donations-field";
import { GigDonations } from "./gig-donations";
import { GalleryVisibilityField } from "./gallery-visibility-field";
import {
  DEFAULT_DONATION_AMOUNTS_CENTS,
  donationCentsSchema,
} from "~/lib/donations";
import { parsePriceToCents } from "~/lib/ticketing/money";
import { rebaseSchedule } from "~/lib/run-sheet/night";
import {
  newScheduleItem,
  type DraftScheduleItem,
  type GigDraft,
  type PosterDraft,
} from "./types";

/**
 * The gig admin form, for both creating and editing.
 *
 * Everything on it — core details, date and time, poster, tags and line-up — is
 * held as a local draft and committed by the single Save button, so there is one
 * answer to "has this been saved?". The only exception is the media gallery,
 * which applies immediately and says so.
 *
 * A new gig uses the same form: the poster file is held in the browser and
 * uploaded the moment the gig exists, and the URL is swapped in place afterwards
 * so creating flows straight into editing.
 */

type MediaRow = {
  id: string;
  type: string;
  url: string | null;
  section: string;
  sortOrder: number;
  creditName: string | null;
  creditUrl: string | null;
  artists: { artistProfile: TaggedArtist }[];
  people: { name: string }[];
  fileUpload: {
    id: string;
    url: string;
    name: string;
    mimeType: string;
    size: number;
    width: number | null;
    height: number | null;
    createdAt: Date | string;
    uploadedBy: { id: string; name: string; email: string } | null;
  } | null;
};

/** The admin-visible shape of `gigs.getForEditor`. */
type LoadedGig = {
  id: string;
  slug: string | null;
  title: string;
  status: GigStatus;
  subtitle: string;
  shortDescription: string | null;
  descriptionLexical: unknown;
  isTba: boolean;
  tbaText: string | null;
  announceAt: Date | null;
  isAffiliated: boolean;
  venue: PickedVenue | null;
  ticketLink: string | null;
  donationsEnabled: boolean;
  showGalleryBeforeGig: boolean;
  donationAmountsCents: number[];
  donationRecommendedIndex: number | null;
  donationDescriptionLexical: unknown;
  gigStartTime: Date | null;
  gigEndTime: Date | null;
  updatedAt: Date | string;
  posterFileUpload: { id: string; name: string } | null;
  widePosterFileUpload: { id: string; name: string } | null;
  media: MediaRow[];
  gigTags: { gigTag: { id: string } }[];
  scheduleItems: {
    id: string;
    kind: DraftScheduleItem["kind"];
    label: string | null;
    role: string | null;
    startsAt: Date | null;
    endsAt: Date | null;
    sortOrder: number;
    notes: string | null;
    leadMinutes: number[];
    recipients: { userId: string }[];
    fires: { offsetMinutes: number; skipped: boolean }[];
    artists: {
      artistProfile: {
        id: string;
        handle: string;
        displayName: string;
        avatarFileId: string | null;
        claimStatus: DraftScheduleItem["artists"][number]["claimStatus"];
        isPublished: boolean;
      };
    }[];
  }[];
  notifyRecipients: { userId: string }[];
  ticketEvents: { id: string; doorsAt: Date | null }[];
};

const emptyDraft = (): GigDraft => ({
  title: "",
  subtitle: "",
  slug: "",
  shortDescription: "",
  descriptionLexical: null,
  isTba: false,
  tbaText: "",
  announceAt: undefined,
  isAffiliated: false,
  venue: null,
  ticketLink: "",
  donationsEnabled: false,
  donationAmounts: DEFAULT_DONATION_AMOUNTS_CENTS.map(dollarText),
  donationRecommendedIndex: 1,
  donationDescription: null,
  startTime: undefined,
  endTime: undefined,
  tagIds: [],
  schedule: [],
  notifyUserIds: [],
  poster: { kind: "keep" },
  widePoster: { kind: "keep" },
});

const draftFromGig = (gig: LoadedGig): GigDraft => ({
  title: gig.title,
  subtitle: gig.subtitle,
  slug: gig.slug ?? "",
  shortDescription: gig.shortDescription ?? "",
  descriptionLexical:
    (gig.descriptionLexical as SerializedEditorState | null) ?? null,
  isTba: gig.isTba,
  tbaText: gig.tbaText ?? "",
  announceAt: gig.announceAt ? new Date(gig.announceAt) : undefined,
  isAffiliated: gig.isAffiliated,
  venue: gig.venue,
  ticketLink: gig.ticketLink ?? "",
  donationsEnabled: gig.donationsEnabled,
  donationAmounts: gig.donationAmountsCents.map(dollarText),
  donationRecommendedIndex: gig.donationRecommendedIndex,
  donationDescription:
    (gig.donationDescriptionLexical as SerializedEditorState | null) ?? null,
  startTime: gig.gigStartTime ? new Date(gig.gigStartTime) : undefined,
  endTime: gig.gigEndTime ? new Date(gig.gigEndTime) : undefined,
  tagIds: gig.gigTags.map((row) => row.gigTag.id),
  schedule: gig.scheduleItems.map((row) =>
    newScheduleItem({
      // A saved row keys by its database id, so a save round-trip does not
      // reorder or remount the timeline.
      key: row.id,
      id: row.id,
      kind: row.kind,
      artists: row.artists.map((artist) => ({
        artistProfileId: artist.artistProfile.id,
        handle: artist.artistProfile.handle,
        displayName: artist.artistProfile.displayName,
        avatarFileId: artist.artistProfile.avatarFileId,
        claimStatus: artist.artistProfile.claimStatus,
        isPublished: artist.artistProfile.isPublished,
      })),
      label: row.label ?? "",
      role: row.role ?? "",
      startsAt: row.startsAt ? new Date(row.startsAt) : null,
      endsAt: row.endsAt ? new Date(row.endsAt) : null,
      sortOrder: row.sortOrder,
      notes: row.notes ?? "",
      leadMinutes: row.leadMinutes,
      recipientUserIds: row.recipients.map((entry) => entry.userId),
    }),
  ),
  notifyUserIds: gig.notifyRecipients.map((row) => row.userId),
  poster: { kind: "keep" },
  widePoster: { kind: "keep" },
});

/** The donate page's settings, which live in the Donations section. */
const donationFingerprint = (draft: GigDraft): string =>
  JSON.stringify({
    donationsEnabled: draft.donationsEnabled,
    donationAmounts: draft.donationAmounts.map((amount) => amount.trim()),
    donationRecommendedIndex: draft.donationRecommendedIndex,
    donationDescription: draft.donationDescription
      ? JSON.stringify(draft.donationDescription)
      : null,
  });

/** Everything else that decides whether the draft differs from what is stored. */
const detailsFingerprint = (draft: GigDraft): string =>
  JSON.stringify({
    title: draft.title.trim(),
    subtitle: draft.subtitle.trim(),
    slug: gigSlug(draft.slug),
    shortDescription: draft.shortDescription.trim(),
    description: draft.descriptionLexical
      ? JSON.stringify(draft.descriptionLexical)
      : null,
    isTba: draft.isTba,
    tbaText: draft.tbaText.trim(),
    announceAt: draft.isTba ? (draft.announceAt?.getTime() ?? null) : null,
    isAffiliated: draft.isAffiliated,
    venueId: draft.venue?.id ?? null,
    ticketLink: draft.ticketLink.trim(),
    startTime: draft.startTime?.getTime() ?? null,
    endTime: draft.endTime?.getTime() ?? null,
    tagIds: [...draft.tagIds].sort(),
    schedule: draft.schedule.map((row) => [
      row.id ?? row.key,
      row.kind,
      row.artists.map((artist) => artist.artistProfileId),
      row.label.trim(),
      row.role.trim(),
      row.startsAt?.getTime() ?? null,
      row.endsAt?.getTime() ?? null,
      row.notes.trim(),
      [...row.leadMinutes].sort((a, b) => a - b),
      [...row.recipientUserIds].sort(),
    ]),
    notifyUserIds: [...draft.notifyUserIds].sort(),
    poster: posterFingerprint(draft.poster),
    widePoster: posterFingerprint(draft.widePoster),
  });

const posterFingerprint = (poster: PosterDraft) =>
  poster.kind === "replace"
    ? `replace:${poster.file.name}:${poster.file.size}:${poster.file.lastModified}`
    : poster.kind;

type FieldErrors = Partial<
  Record<
    | "title"
    | "subtitle"
    | "startTime"
    | "endTime"
    | "announceAt"
    | "ticketLink"
    | "donationAmounts",
    string
  >
>;

const validate = (draft: GigDraft): FieldErrors => {
  const errors: FieldErrors = {};
  if (!draft.title.trim()) errors.title = "A title is required";
  if (!draft.subtitle.trim()) errors.subtitle = "A subtitle is required";
  if (!draft.startTime) errors.startTime = "A start time is required";
  if (draft.startTime && draft.endTime && draft.endTime < draft.startTime) {
    errors.endTime = "The end time cannot be before the start time";
  }
  if (
    draft.isTba &&
    draft.announceAt &&
    draft.startTime &&
    draft.announceAt >= draft.startTime
  ) {
    errors.announceAt = "Announce the gig before it starts";
  }
  const link = draft.ticketLink.trim();
  if (link) {
    try {
      const url = new URL(link);
      if (url.protocol !== "http:" && url.protocol !== "https:") {
        errors.ticketLink =
          "The ticket link must start with http:// or https://";
      }
    } catch {
      errors.ticketLink = "That does not look like a valid URL";
    }
  }
  const badAmount = draft.donationAmounts
    .map((amount) => donationCentsSchema.safeParse(parsePriceToCents(amount)))
    .find((parsed) => !parsed.success);
  if (badAmount) {
    errors.donationAmounts =
      badAmount.error.issues[0]?.code === "invalid_type"
        ? "Each amount needs to be a number of dollars, like 15"
        : (badAmount.error.issues[0]?.message ?? "Check the amounts");
  }
  return errors;
};

type SaveState = "idle" | "dirty" | "saving" | "saved" | "error";

export function GigEditor({ gigId: initialGigId }: { gigId: string | null }) {
  const router = useRouter();
  const { value: editorTab, onValueChange: setEditorTab } = useTabParam(
    ["details", "gallery", "tasks", "donations"],
    "section",
  );
  const utils = api.useUtils();

  const [gigId, setGigId] = useState(initialGigId);
  const [draft, setDraft] = useState<GigDraft>(emptyDraft);
  const [baseline, setBaseline] = useState<GigDraft>(emptyDraft);
  const [hydratedVersion, setHydratedVersion] = useState<string | null>(null);
  const [saveState, setSaveState] = useState<SaveState>("idle");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [isDeleteOpen, setIsDeleteOpen] = useState(false);
  const [posterProgress, setPosterProgress] = useState<number | null>(null);
  const [widePosterProgress, setWidePosterProgress] = useState<number | null>(
    null,
  );

  const isNew = gigId === null;
  const isSaving = saveState === "saving";

  const query = api.gigs.getForEditor.useQuery(
    { id: gigId ?? "" },
    { enabled: gigId !== null },
  );
  // The query returns Prisma's own payload type; `LoadedGig` is the same shape
  // spelled out, so the draft mapping below reads without chasing generics.
  const gig = (query.data ?? null) as unknown as LoadedGig | null;

  // A cue that has already gone out is history: "running late" leaves it alone
  // and the row says so.
  const firedItemIds = useMemo(
    () =>
      new Set(
        (gig?.scheduleItems ?? [])
          .filter((row) => row.fires.some((fire) => !fire.skipped))
          .map((row) => row.id),
      ),
    [gig],
  );

  // Seeds a new doors row once. The buy page keeps its own door time.
  const ticketEventDoorsAt = gig?.ticketEvents[0]?.doorsAt ?? null;

  const detailsDirty = useMemo(
    () => detailsFingerprint(draft) !== detailsFingerprint(baseline),
    [draft, baseline],
  );
  const donationsDirty = useMemo(
    () => donationFingerprint(draft) !== donationFingerprint(baseline),
    [draft, baseline],
  );
  const isDirty = detailsDirty || donationsDirty;

  /**
   * Adopt server state when it is genuinely newer, but never on top of unsaved
   * edits or mid-save: a background refetch must not eat what is being typed,
   * and the poster file being held for upload must survive until it lands.
   */
  const serverVersion = gig
    ? `${gig.id}:${new Date(gig.updatedAt).getTime()}`
    : null;
  if (gig && serverVersion !== hydratedVersion && !isSaving && !isDirty) {
    const next = draftFromGig(gig);
    setHydratedVersion(serverVersion);
    setDraft(next);
    setBaseline(next);
  }

  useUnsavedChangesWarning({ enabled: isDirty && !isSaving });

  // "Saved" is a flash of confirmation, not a resting state.
  useEffect(() => {
    if (saveState !== "saved") return;
    const timer = setTimeout(() => setSaveState("idle"), 2500);
    return () => clearTimeout(timer);
  }, [saveState]);

  const update = useCallback(
    <K extends keyof GigDraft>(key: K, value: GigDraft[K]) => {
      setDraft((current) => ({ ...current, [key]: value }));
      // Editing a field clears its complaint rather than leaving it stale.
      setErrors((current) => {
        if (!(key in current)) return current;
        const next = { ...current };
        delete next[key as keyof FieldErrors];
        return next;
      });
    },
    [],
  );

  /**
   * Moving the gig moves its run sheet.
   *
   * Times on the run sheet are times of night, resolved against the gig's date.
   * Change the date without carrying them along and a gig moved from Friday to
   * Saturday keeps announcing itself on Friday.
   */
  const moveGigTo = useCallback((value: Date | undefined) => {
    setDraft((current) => ({
      ...current,
      startTime: value,
      schedule:
        current.startTime && value
          ? rebaseSchedule(current.schedule, current.startTime, value)
          : current.schedule,
    }));
    setErrors((current) => {
      if (!("startTime" in current)) return current;
      const next = { ...current };
      delete next.startTime;
      return next;
    });
  }, []);

  const createGig = api.gigs.create.useMutation();
  const saveGig = api.gigs.saveAll.useMutation();
  const setPoster = api.gigs.setPosterFromUpload.useMutation();
  const clearPoster = api.gigs.clearPoster.useMutation();
  const deleteGig = api.gigs.delete.useMutation({
    onSuccess: () => {
      toast.success("Gig deleted");
      router.push("/admin/gigs");
    },
    onError: (err) => toast.error(err.message || "Failed to delete the gig"),
  });

  // Draft and live is one flag on the gig, so the same two mutations serve the
  // import wizard and this page. A gig that arrived by import can be finished
  // here, and a gig typed in by hand can be pulled off the site the same way.
  const publishGig = api.gigImport.publish.useMutation({
    onSuccess: async () => {
      await utils.gigs.getForEditor.invalidate({ id: gigId ?? "" });
      await utils.gigs.getAll.invalidate();
      toast.success("The gig is live");
    },
    onError: (err) => toast.error(err.message),
  });
  const unpublishGig = api.gigImport.unpublish.useMutation({
    onSuccess: async () => {
      await utils.gigs.getForEditor.invalidate({ id: gigId ?? "" });
      await utils.gigs.getAll.invalidate();
      toast.success("Taken off the site");
    },
    onError: (err) => toast.error(err.message),
  });

  const {
    upload: uploadPoster,
    items: posterItems,
    reset: resetPosterUpload,
  } = useUpload("gigPoster", {
    onError: (message) => toast.error(message),
  });
  const transferProgress = posterItems.at(-1)?.progress ?? 0;
  const {
    upload: uploadWidePoster,
    items: widePosterItems,
    reset: resetWidePosterUpload,
  } = useUpload("gigWidePoster", {
    onError: (message) => toast.error(message),
  });
  const wideTransferProgress = widePosterItems.at(-1)?.progress ?? 0;

  const save = useCallback(async () => {
    if (isSaving) return;

    const found = validate(draft);
    setErrors(found);
    const [firstKey, firstError] =
      Object.entries(found).find(([, message]) => message) ?? [];
    if (firstError) {
      // Show the section the complaint is in. A new gig has only Details.
      if (gigId) {
        setEditorTab(firstKey === "donationAmounts" ? "donations" : "details");
      }
      setSaveState("error");
      setErrorMessage(firstError);
      toast.error(firstError);
      return;
    }
    if (!draft.startTime) return; // Narrowing; `validate` already caught this.

    setSaveState("saving");
    setErrorMessage(null);

    const core = {
      title: draft.title.trim(),
      subtitle: draft.subtitle.trim(),
      slug: draft.slug,
      shortDescription: draft.shortDescription.trim(),
      descriptionLexical: draft.descriptionLexical,
      isTba: draft.isTba,
      tbaText: draft.tbaText.trim() || null,
      announceAt: draft.isTba ? (draft.announceAt ?? null) : null,
      isAffiliated: draft.isAffiliated,
      venueId: draft.venue?.id ?? null,
      ticketLink: draft.ticketLink.trim() || null,
      donationsEnabled: draft.donationsEnabled,
      // `validate` has already checked every amount parses.
      donationAmountsCents: draft.donationAmounts.map(
        (amount) => parsePriceToCents(amount) ?? 0,
      ),
      donationRecommendedIndex: draft.donationRecommendedIndex,
      donationDescriptionLexical: draft.donationDescription,
      gigStartTime: draft.startTime,
      gigEndTime: draft.endTime ?? null,
      tagIds: draft.tagIds,
      scheduleItems: draft.schedule.map((row) => ({
        id: row.id,
        kind: row.kind,
        artistProfileIds: row.artists.map((artist) => artist.artistProfileId),
        label: row.label.trim() || null,
        role: row.role.trim() || null,
        startsAt: row.startsAt,
        endsAt: row.endsAt,
        notes: row.notes.trim() || null,
        leadMinutes: row.leadMinutes,
        recipientUserIds: row.recipientUserIds,
      })),
      notifyUserIds: draft.notifyUserIds,
    };

    try {
      let id = gigId;
      const creating = id === null;

      if (id === null) {
        const created = await createGig.mutateAsync({
          ...core,
          ticketLink: core.ticketLink ?? undefined,
          gigEndTime: core.gigEndTime ?? undefined,
        });
        id = created.id;
        setGigId(id);
        // Swap the URL without navigating: the form carries on in edit mode
        // rather than remounting and losing its place.
        window.history.replaceState(null, "", `/admin/gigs/${id}`);
      } else {
        await saveGig.mutateAsync({ id, ...core });
      }

      // The posters go last: their bytes are keyed under the gig, so they need
      // the gig to exist, and they are the one step that cannot join the
      // transaction.
      const gigIdForPosters = id;
      const commitPoster = async (
        slot: "poster" | "wide",
        poster: PosterDraft,
        upload: (file: File) => Promise<{ id: string } | undefined>,
        noun: string,
      ) => {
        if (poster.kind === "replace") {
          const uploaded = await upload(poster.file);
          if (!uploaded) {
            throw new Error(
              `The gig was saved, but the ${noun} did not upload. Try saving again.`,
            );
          }
          await setPoster.mutateAsync({
            gigId: gigIdForPosters,
            fileUploadId: uploaded.id,
            slot,
          });
        } else if (poster.kind === "remove") {
          await clearPoster.mutateAsync({
            gigId: gigIdForPosters,
            deleteFile: false,
            slot,
          });
        }
      };
      await commitPoster(
        "poster",
        draft.poster,
        async (file) => {
          // Clear any previous attempt so the progress bar starts from this one.
          resetPosterUpload();
          setPosterProgress(0);
          const [uploaded] = await uploadPoster([file], {
            context: { gigId: gigIdForPosters },
          });
          return uploaded;
        },
        "poster",
      );
      await commitPoster(
        "wide",
        draft.widePoster,
        async (file) => {
          resetWidePosterUpload();
          setWidePosterProgress(0);
          const [uploaded] = await uploadWidePoster([file], {
            context: { gigId: gigIdForPosters },
          });
          return uploaded;
        },
        "wide poster",
      );

      await utils.gigs.getById.invalidate({ id });
      await utils.gigs.getForEditor.invalidate({ id });
      // The baseline is what actually went to the server. The draft keeps
      // anything typed while the save was in flight, minus the poster files
      // just consumed — unless a different one was picked in the meantime.
      const saved: GigDraft = {
        ...draft,
        poster: { kind: "keep" },
        widePoster: { kind: "keep" },
      };
      setBaseline(saved);
      setDraft((current) => ({
        ...current,
        poster:
          current.poster === draft.poster ? { kind: "keep" } : current.poster,
        widePoster:
          current.widePoster === draft.widePoster
            ? { kind: "keep" }
            : current.widePoster,
      }));
      setSaveState("saved");
      toast.success(creating ? "Gig created" : "Changes saved");
    } catch (err) {
      const message =
        err instanceof Error ? err.message : "Something went wrong saving";
      setSaveState("error");
      setErrorMessage(message);
      toast.error(message);
    } finally {
      setPosterProgress(null);
      setWidePosterProgress(null);
    }
  }, [
    clearPoster,
    createGig,
    draft,
    gigId,
    isSaving,
    resetPosterUpload,
    resetWidePosterUpload,
    saveGig,
    setEditorTab,
    setPoster,
    uploadPoster,
    uploadWidePoster,
    utils,
  ]);

  // Ctrl/Cmd+S, because this is a form people live in. The listener is bound
  // once and reads the latest `save` through a ref, rather than being torn down
  // and rebound on every keystroke.
  const saveRef = useRef(save);
  useEffect(() => {
    saveRef.current = save;
  }, [save]);
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "s") {
        event.preventDefault();
        void saveRef.current();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  // A fresh edit outranks the lingering "Saved" flash.
  const status: SaveState =
    isDirty && (saveState === "idle" || saveState === "saved")
      ? "dirty"
      : saveState;

  if (!isNew && query.isLoading) {
    return (
      <AdminSection
        title="Manage gig"
        backLink={{ href: "/admin/gigs", label: "Gigs" }}
      >
        <div className="text-muted-foreground flex items-center gap-2 py-12">
          <Loader2 className="h-5 w-5 animate-spin" />
          <span>Loading gig...</span>
        </div>
      </AdminSection>
    );
  }

  if (!isNew && !query.isLoading && !gig) {
    return (
      <AdminSection
        title="Gig not found"
        backLink={{ href: "/admin/gigs", label: "Gigs" }}
      >
        <p className="text-muted-foreground py-12">
          That gig does not exist, or it has been deleted.
        </p>
      </AdminSection>
    );
  }

  return (
    <AdminSection
      title={isNew ? "Create gig" : "Manage gig"}
      subtitle={isNew ? undefined : (gig?.title ?? undefined)}
      backLink={{ href: "/admin/gigs", label: "Gigs" }}
      actions={
        <div className="flex flex-wrap items-center gap-2">
          {gig ? (
            <GigStatusBadge
              status={gig.status}
              startsAt={gig.gigStartTime}
              endsAt={gig.gigEndTime}
              flags={gig}
              announceAt={gig.announceAt}
            />
          ) : null}
          {gig?.status === GigStatus.DRAFT ? (
            <Button
              onClick={() => publishGig.mutate({ gigId: gig.id })}
              disabled={publishGig.isPending || isSaving}
            >
              {publishGig.isPending ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : null}
              Publish
            </Button>
          ) : null}
          {gig?.status === GigStatus.PUBLISHED ? (
            <Button
              variant="outline"
              onClick={() => unpublishGig.mutate({ gigId: gig.id })}
              disabled={unpublishGig.isPending || isSaving}
            >
              {unpublishGig.isPending ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : null}
              Take off site
            </Button>
          ) : null}
          {gigId ? <QuickActionsMenu gigId={gigId} /> : null}
          {gigId ? (
            <Button variant="outline" asChild>
              <a
                href={gig ? gigPath(gig) : `/gigs/${gigId}`}
                target="_blank"
                rel="noreferrer"
              >
                <ExternalLink className="h-4 w-4" />
                View gig
              </a>
            </Button>
          ) : null}
          {gigId ? (
            <Button
              variant="destructive"
              onClick={() => setIsDeleteOpen(true)}
              disabled={deleteGig.isPending || isSaving}
            >
              <Trash2 className="h-4 w-4" />
              Delete
            </Button>
          ) : null}
        </div>
      }
    >
      {gigId ? (
        <SectionNav
          title={gig?.title ?? "Gig"}
          status={
            gig ? (
              <GigStatusBadge
                status={gig.status}
                startsAt={gig.gigStartTime}
                endsAt={gig.gigEndTime}
                flags={gig}
                announceAt={gig.announceAt}
              />
            ) : undefined
          }
          backLink={{ href: "/admin/gigs", label: "Gigs" }}
          groups={[
            {
              items: [
                {
                  value: "details",
                  label: "Details",
                  icon: FileText,
                  dirty: detailsDirty,
                },
                { value: "gallery", label: "Gallery", icon: Images },
                { value: "tasks", label: "Tasks", icon: ListChecks },
                {
                  value: "donations",
                  label: "Donations",
                  icon: HeartHandshake,
                  dirty: donationsDirty,
                },
              ],
            },
          ]}
          value={editorTab}
          onValueChange={setEditorTab}
        />
      ) : null}
      {gigId && editorTab === "tasks" ? <GigTasks gigId={gigId} /> : null}
      {gigId && gig && editorTab === "gallery" ? (
        // Its sections are cards already, so on a phone this one drops its
        // own chrome and gives them the width. Media saves as it goes.
        <Card className="max-sm:gap-4 max-sm:border-0 max-sm:bg-transparent max-sm:py-0 max-sm:shadow-none">
          <CardHeader className="max-sm:px-0">
            <CardTitle>Media gallery</CardTitle>
            <CardDescription>
              Photos and video for the featured and gallery sections. Drag or
              use ⋯ to reorder.
            </CardDescription>
          </CardHeader>
          <CardContent className="max-sm:px-0">
            <GalleryVisibilityField
              gigId={gigId}
              enabled={gig.showGalleryBeforeGig}
            />
            <GigMediaManager
              gigId={gigId}
              media={gig.media ?? []}
              lineUp={lineUpArtists(gig.scheduleItems)}
              onRefetch={() => void query.refetch()}
            />
          </CardContent>
        </Card>
      ) : null}
      {/* Details and Donations share the draft, so they share the one Save. */}
      <div hidden={editorTab !== "details" && editorTab !== "donations"}>
        {/* The page's one and only Save, kept in reach of every field. */}
        <SaveBar
          status={status}
          errorMessage={errorMessage}
          message={
            status === "idle"
              ? isNew
                ? "Fill in the details, then create the gig."
                : "Everything on this page is up to date."
              : null
          }
          saveLabel={isNew ? "Create gig" : "Save"}
          isSaving={isSaving}
          onSave={() => void save()}
          onDiscard={
            isDirty && !isNew
              ? () => {
                  setDraft(baseline);
                  setErrors({});
                  setErrorMessage(null);
                  setSaveState("idle");
                }
              : undefined
          }
        >
          {gigId ? (
            <div
              hidden={editorTab !== "donations"}
              className="flex flex-col gap-6"
            >
              <DonationsField
                enabled={draft.donationsEnabled}
                amounts={draft.donationAmounts}
                recommended={draft.donationRecommendedIndex}
                description={draft.donationDescription}
                onDescriptionChange={(value) =>
                  update("donationDescription", value)
                }
                editorNamespace={`gig-donation-${gigId}`}
                onRecommendedChange={(index) =>
                  update("donationRecommendedIndex", index)
                }
                onEnabledChange={(on) => update("donationsEnabled", on)}
                onAmountsChange={(amounts) =>
                  update("donationAmounts", amounts)
                }
                error={errors.donationAmounts}
                disabled={isSaving}
              />
              {editorTab === "donations" ? (
                <GigDonations gigId={gigId} />
              ) : null}
            </div>
          ) : null}
          <div
            hidden={editorTab !== "details"}
            className="grid grid-cols-1 gap-6 xl:grid-cols-12"
          >
            <div className="flex flex-col gap-6 xl:col-span-8">
              <Card>
                <CardHeader>
                  <CardTitle>Core details</CardTitle>
                  <CardDescription>
                    Title, venue, subtitle and event details
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-5">
                  <Field
                    id="gig-title"
                    label="Title"
                    error={errors.title}
                    required
                  >
                    <Input
                      id="gig-title"
                      value={draft.title}
                      onChange={(e) => update("title", e.target.value)}
                      aria-invalid={Boolean(errors.title)}
                    />
                  </Field>

                  <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                    <div role="group" aria-label="Venue" className="space-y-2">
                      <div className="text-sm font-medium">Venue</div>
                      <VenuePicker
                        value={draft.venue}
                        onChange={(venue) => {
                          update("venue", venue);
                          if (venue) update("subtitle", venue.name);
                        }}
                        createLabel="Create & use for this gig"
                        disabled={isSaving}
                      />
                    </div>
                    <Field
                      id="gig-subtitle"
                      label="Subtitle"
                      hint="Selecting a venue replaces this text. You can edit it afterwards."
                      error={errors.subtitle}
                      required
                    >
                      <Input
                        id="gig-subtitle"
                        value={draft.subtitle}
                        onChange={(e) => update("subtitle", e.target.value)}
                        aria-invalid={Boolean(errors.subtitle)}
                      />
                    </Field>
                  </div>

                  <Field
                    id="gig-slug"
                    label="URL"
                    hint={
                      gig?.slug &&
                      gigSlug(draft.slug || draft.title) !== gig.slug
                        ? "Changing it breaks links already shared."
                        : `/gigs/${gigSlug(draft.slug || draft.title) || "…"}${
                            draft.isTba ? ", once announced" : ""
                          }`
                    }
                  >
                    <Input
                      id="gig-slug"
                      value={draft.slug}
                      onChange={(e) => update("slug", e.target.value)}
                      placeholder={gigSlug(draft.title) || "auto"}
                    />
                  </Field>

                  <Field
                    id="gig-short-description"
                    label="Short description"
                    hint="Used on cards and listings."
                  >
                    <Textarea
                      id="gig-short-description"
                      rows={3}
                      placeholder="Short summary for cards..."
                      value={draft.shortDescription}
                      onChange={(e) =>
                        update("shortDescription", e.target.value)
                      }
                    />
                  </Field>

                  <div className="flex flex-col gap-2">
                    <Label>Description</Label>
                    <LexicalRichTextEditor
                      value={draft.descriptionLexical}
                      onChange={(value) => update("descriptionLexical", value)}
                      namespace={`gig-description-${gigId ?? "new"}`}
                      placeholder="Describe the gig, line-up, venue info..."
                      ariaLabel="Description"
                      minHeight="14rem"
                    />
                  </div>

                  <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                    <div className="flex flex-col gap-2">
                      <Label htmlFor="gig-mode">Mode</Label>
                      <GigFlagsField
                        id="gig-mode"
                        value={draft}
                        onChange={update}
                      />
                      <p className="text-muted-foreground text-xs">
                        Both off is a normal gig.
                      </p>
                      {draft.isTba ? (
                        <Field
                          id="gig-tba-text"
                          label="Text below TBA poster"
                          hint="Replaces Date & time TBA on Home. The poster overlay always says TBA."
                        >
                          <Input
                            id="gig-tba-text"
                            value={draft.tbaText}
                            onChange={(e) => update("tbaText", e.target.value)}
                            maxLength={120}
                            placeholder="Date & time TBA"
                          />
                        </Field>
                      ) : null}
                      {draft.isTba ? (
                        <Field
                          id="gig-announce-at"
                          label="Announce on"
                          hint="The gig drops TBA by itself at this time. Leave empty to announce it by hand."
                          error={errors.announceAt}
                        >
                          <DateTimePicker
                            date={draft.announceAt}
                            onDateChange={(value) =>
                              update("announceAt", value)
                            }
                            placeholder="Announce by hand"
                            showTime
                            clearable
                          />
                        </Field>
                      ) : null}
                    </div>
                    <Field
                      id="gig-ticket-link"
                      label="Ticket link"
                      hint="Leave empty if tickets are sold on this site."
                      error={errors.ticketLink}
                    >
                      <Input
                        id="gig-ticket-link"
                        type="url"
                        placeholder="https://example.com/tickets"
                        value={draft.ticketLink}
                        onChange={(e) => update("ticketLink", e.target.value)}
                        aria-invalid={Boolean(errors.ticketLink)}
                      />
                    </Field>
                  </div>
                </CardContent>
              </Card>

              <RunSheetField
                schedule={draft.schedule}
                onChange={(schedule) => update("schedule", schedule)}
                notifyUserIds={draft.notifyUserIds}
                onNotifyChange={(notifyUserIds) =>
                  update("notifyUserIds", notifyUserIds)
                }
                gigStart={draft.startTime}
                firedItemIds={firedItemIds}
                ticketEventDoorsAt={ticketEventDoorsAt}
                gigId={gigId}
                hasUnsavedChanges={isDirty}
                disabled={isSaving}
              />

              <PosterField
                gigTitle={draft.title}
                current={
                  gig?.posterFileUpload
                    ? {
                        fileUploadId: gig.posterFileUpload.id,
                        name: gig.posterFileUpload.name,
                      }
                    : null
                }
                draft={draft.poster}
                onChange={(poster) => update("poster", poster)}
                uploadProgress={
                  posterProgress === null ? null : Math.max(1, transferProgress)
                }
                disabled={isSaving}
              />

              <PosterField
                shape="wide"
                gigTitle={draft.title}
                current={
                  gig?.widePosterFileUpload
                    ? {
                        fileUploadId: gig.widePosterFileUpload.id,
                        name: gig.widePosterFileUpload.name,
                      }
                    : null
                }
                draft={draft.widePoster}
                onChange={(widePoster) => update("widePoster", widePoster)}
                uploadProgress={
                  widePosterProgress === null
                    ? null
                    : Math.max(1, wideTransferProgress)
                }
                disabled={isSaving}
              />
            </div>

            <div className="flex flex-col gap-6 xl:col-span-4">
              <Card>
                <CardHeader>
                  <CardTitle>Date & time</CardTitle>
                  <CardDescription>
                    When the gig starts and ends
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-4">
                  <Field
                    id="gig-start"
                    label="Start"
                    error={errors.startTime}
                    required
                  >
                    <DateTimePicker
                      date={draft.startTime}
                      onDateChange={moveGigTo}
                      placeholder="Select start time"
                      showTime
                    />
                  </Field>
                  <Field id="gig-end" label="End" error={errors.endTime}>
                    <DateTimePicker
                      date={draft.endTime}
                      onDateChange={(value) => update("endTime", value)}
                      placeholder="Select end time"
                      showTime
                      clearable
                    />
                  </Field>
                </CardContent>
              </Card>

              <TagsField
                tagIds={draft.tagIds}
                onChange={(tagIds) => update("tagIds", tagIds)}
                disabled={isSaving}
              />
            </div>

            {gigId && gig ? (
              <div className="xl:col-span-12">
                <PhotoSignupPanel gigId={gigId} gigTitle={gig.title} />
              </div>
            ) : null}

            {/* A room is a gig, so there is nothing to create — but there is no gig
            to have a room about until this one is saved. */}
            {gigId ? (
              <div className="xl:col-span-12">
                <GigChatPanel gigId={gigId} />
              </div>
            ) : null}
          </div>
        </SaveBar>
      </div>
      <AlertDialog open={isDeleteOpen} onOpenChange={setIsDeleteOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete gig</AlertDialogTitle>
            <AlertDialogDescription>
              This permanently deletes &quot;{gig?.title}&quot;. Media, tags,
              line-up and poster associations go with it. This cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleteGig.isPending}>
              Cancel
            </AlertDialogCancel>
            <AlertDialogAction
              onClick={() => gigId && deleteGig.mutate({ id: gigId })}
              disabled={deleteGig.isPending}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              {deleteGig.isPending ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  Deleting...
                </>
              ) : (
                "Delete gig"
              )}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </AdminSection>
  );
}

function Field({
  id,
  label,
  hint,
  error,
  required,
  children,
}: {
  id: string;
  label: string;
  hint?: string;
  error?: string;
  required?: boolean;
  children: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-2">
      <Label htmlFor={id}>
        {label}
        {required ? <span className="text-destructive ml-0.5">*</span> : null}
      </Label>
      {children}
      {error ? (
        <p className="text-destructive text-xs">{error}</p>
      ) : hint ? (
        <p className="text-muted-foreground text-xs">{hint}</p>
      ) : null}
    </div>
  );
}
