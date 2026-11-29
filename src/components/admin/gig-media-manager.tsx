"use client";

import { useState, useRef, useEffect, useMemo } from "react";
import {
  DndContext,
  DragOverlay,
  PointerSensor,
  useSensor,
  useSensors,
  type DragStartEvent,
  type DragEndEvent,
  type DragOverEvent,
  useDroppable,
  MeasuringStrategy,
  closestCenter,
} from "@dnd-kit/core";
import { restrictToWindowEdges } from "@dnd-kit/modifiers";
import {
  SortableContext,
  useSortable,
  rectSortingStrategy,
  arrayMove,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import Image from "next/image";
import { toast } from "sonner";
import { api } from "~/trpc/react";
import { formatDateTime } from "~/lib/date-utils";
import { useUpload } from "~/hooks/use-upload";
import { UploadProgressList } from "~/components/uploads/upload-progress-list";
import { Button } from "~/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "~/components/ui/card";
import { Label } from "~/components/ui/label";
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "~/components/ui/dialog";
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
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "~/components/ui/dropdown-menu";
import {
  Loader2,
  Upload,
  Trash2,
  GripVertical,
  X,
  ImageIcon,
  Film,
  Info,
  Copy,
  Check,
  ExternalLink,
  Save,
  RotateCcw,
  FolderOpen,
  CheckCircle2,
  AlertTriangle,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  MoreHorizontal,
  Star,
  SquareCheck,
  Tag,
  Users,
} from "lucide-react";
import { getMediaDisplayUrl, getMediaDownloadUrl } from "~/lib/media-url";
import { VideoPlayer } from "~/components/media/video-player";
import {
  MediaViewer,
  type ViewerSelection,
} from "~/components/media/media-viewer";
import {
  CreditDialog,
  CreditFields,
  EMPTY_CREDIT,
  creditErrors,
} from "~/components/admin/media-credit";
import type { PhotoCreditInput } from "~/lib/photo-credit";
import {
  ArtistTagDialog,
  type TaggedArtist,
} from "~/components/admin/media-artist-tags";

type MediaItem = {
  id: string;
  type: string;
  url: string | null;
  section: string;
  sortOrder: number;
  creditName: string | null;
  creditUrl: string | null;
  artists: { artistProfile: TaggedArtist }[];
  fileUploadId?: string | null;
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

type GigMediaManagerProps = {
  gigId: string;
  media: MediaItem[];
  /** The gig's lineup, offered first when tagging artists. */
  lineUp: TaggedArtist[];
  onRefetch: () => void;
};

type SectionItems = {
  featured: string[];
  gallery: string[];
};

type Section = "featured" | "gallery";

/** Select mode on the grids: tiles toggle a selection instead of dragging. */
type Selecting = {
  selected: ReadonlySet<string>;
  onToggle: (id: string, range: boolean) => void;
} | null;

const creditOf = (item: MediaItem): PhotoCreditInput => ({
  name: item.creditName ?? "",
  url: item.creditUrl ?? "",
});
type MoveDirection = "start" | "back" | "forward" | "end";

// Every per-item action in one menu, so touch screens (no hover) can reach
// them all. Desktop also gets the hover quick buttons beside it.
function MediaItemMenu({
  item,
  currentSection,
  canMoveBack,
  canMoveForward,
  onDelete,
  onInfo,
  onMove,
  onMoveToSection,
}: {
  item: MediaItem;
  currentSection: Section;
  canMoveBack: boolean;
  canMoveForward: boolean;
  onDelete: (id: string) => void;
  onInfo: (item: MediaItem) => void;
  onMove: (id: string, direction: MoveDirection) => void;
  onMoveToSection: (id: string, target: Section) => void;
}) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="secondary"
          size="sm"
          className="h-7 w-7 p-0 pointer-coarse:h-10 pointer-coarse:w-10"
          aria-label="Media actions"
          title="More actions"
        >
          <MoreHorizontal className="h-3 w-3 pointer-coarse:h-5 pointer-coarse:w-5" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="end"
        className="w-52 pointer-coarse:[&_[data-slot=dropdown-menu-item]]:py-2.5"
      >
        <DropdownMenuItem onSelect={() => onInfo(item)}>
          <Info /> Details
        </DropdownMenuItem>
        {currentSection === "gallery" ? (
          <DropdownMenuItem
            onSelect={() => onMoveToSection(item.id, "featured")}
          >
            <Star /> Move to featured
          </DropdownMenuItem>
        ) : (
          <DropdownMenuItem
            onSelect={() => onMoveToSection(item.id, "gallery")}
          >
            <ImageIcon /> Move to gallery
          </DropdownMenuItem>
        )}
        <DropdownMenuSeparator />
        <DropdownMenuItem
          disabled={!canMoveBack}
          onSelect={() => onMove(item.id, "start")}
        >
          <ChevronsLeft /> Move to start
        </DropdownMenuItem>
        <DropdownMenuItem
          disabled={!canMoveBack}
          onSelect={() => onMove(item.id, "back")}
        >
          <ChevronLeft /> Move back
        </DropdownMenuItem>
        <DropdownMenuItem
          disabled={!canMoveForward}
          onSelect={() => onMove(item.id, "forward")}
        >
          <ChevronRight /> Move forward
        </DropdownMenuItem>
        <DropdownMenuItem
          disabled={!canMoveForward}
          onSelect={() => onMove(item.id, "end")}
        >
          <ChevronsRight /> Move to end
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem
          variant="destructive"
          onSelect={() => onDelete(item.id)}
        >
          <Trash2 /> Delete
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

// Sortable media tile. Drag from the grip handle (touch-action: none, so the
// rest of the tile still scrolls the page on touch); everything else lives in
// MediaItemMenu, which is always visible on touch screens.
function SortableMediaItem({
  item,
  onDelete,
  onInfo,
  onMove,
  onMoveToSection,
  currentSection,
  canMoveBack,
  canMoveForward,
  isDeleting,
  isDragOverlay = false,
  selecting = null,
}: {
  item: MediaItem;
  onDelete: (id: string) => void;
  onInfo: (item: MediaItem) => void;
  onMove: (id: string, direction: MoveDirection) => void;
  onMoveToSection: (id: string, target: Section) => void;
  currentSection: Section;
  canMoveBack: boolean;
  canMoveForward: boolean;
  isDeleting: boolean;
  isDragOverlay?: boolean;
  selecting?: Selecting;
}) {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({
    id: item.id,
    disabled: !!selecting,
    data: {
      type: "media",
      item,
      section: item.section,
    },
  });

  const [isLoading, setIsLoading] = useState(true);
  const [hasError, setHasError] = useState(false);

  const url = getMediaDisplayUrl(item);
  const isVideo = item.type === "video";
  const isSelected = selecting?.selected.has(item.id) ?? false;

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.4 : 1,
    zIndex: isDragging ? 1 : 0,
  };

  // For drag overlay, use simpler styling
  if (isDragOverlay) {
    return (
      <div className="border-primary bg-muted relative aspect-video w-40 overflow-hidden rounded-lg border-2 shadow-2xl sm:w-64">
        {isVideo ? (
          <div className="relative h-full w-full">
            <video
              src={url}
              className="h-full w-full bg-black object-contain"
              muted
              playsInline
              preload="metadata"
            />
            <div className="absolute bottom-2 left-2 rounded bg-black/60 px-2 py-1">
              <Film className="h-3 w-3 text-white" />
            </div>
          </div>
        ) : (
          <Image
            src={url}
            alt="Media preview"
            fill
            sizes="256px"
            className="object-cover"
          />
        )}
        {item.fileUpload?.name && (
          <div className="absolute right-0 bottom-0 left-0 bg-linear-to-t from-black/80 to-transparent p-2">
            <p className="truncate text-xs text-white">
              {item.fileUpload.name}
            </p>
          </div>
        )}
      </div>
    );
  }

  return (
    <div
      ref={setNodeRef}
      style={style}
      className={`group bg-muted relative aspect-square overflow-hidden rounded-lg border transition-all sm:aspect-video ${
        isDragging
          ? "ring-primary scale-95 opacity-50 ring-2"
          : isSelected
            ? "ring-primary ring-2"
            : "hover:ring-primary/50 hover:ring-1"
      }`}
    >
      {selecting ? (
        <div
          aria-hidden
          className={`pointer-events-none absolute top-1.5 left-1.5 z-10 flex h-6 w-6 items-center justify-center rounded border-2 ${
            isSelected
              ? "border-primary bg-primary text-primary-foreground"
              : "border-white/80 bg-black/50"
          }`}
        >
          {isSelected && <Check className="h-4 w-4" />}
        </div>
      ) : (
        <div
          {...attributes}
          {...listeners}
          aria-label="Drag to reorder"
          className="absolute top-1.5 left-1.5 z-10 flex h-7 w-7 cursor-grab touch-none items-center justify-center rounded bg-black/60 select-none active:cursor-grabbing pointer-coarse:h-10 pointer-coarse:w-10"
        >
          <GripVertical className="h-4 w-4 text-white pointer-coarse:h-5 pointer-coarse:w-5" />
        </div>
      )}

      {/* Placeholder - shown while loading or on error */}
      {(isLoading || hasError) && (
        <div className="bg-muted/50 absolute inset-0 z-0 flex items-center justify-center">
          <div className="text-muted-foreground flex flex-col items-center gap-2">
            <ImageIcon className="h-12 w-12" />
            <p className="text-xs">
              {hasError ? "Failed to load" : "Loading…"}
            </p>
          </div>
        </div>
      )}

      {/* Media Preview - Clickable to open info */}
      <button
        type="button"
        className="absolute inset-0 z-0 cursor-pointer"
        onClick={(e) =>
          selecting ? selecting.onToggle(item.id, e.shiftKey) : onInfo(item)
        }
        aria-label={selecting ? "Select media" : "View media details"}
        aria-pressed={selecting ? isSelected : undefined}
      >
        {isVideo ? (
          <div className="relative h-full w-full">
            <video
              src={url}
              className="h-full w-full bg-black object-contain"
              muted
              playsInline
              preload="metadata"
              onLoadedData={() => setIsLoading(false)}
              onError={() => {
                setIsLoading(false);
                setHasError(true);
              }}
            />
            <div className="absolute bottom-2 left-2 rounded bg-black/60 px-2 py-1">
              <Film className="h-3 w-3 text-white" />
            </div>
          </div>
        ) : (
          <Image
            src={url}
            alt="Media preview"
            fill
            sizes="(max-width: 640px) 50vw, 30vw"
            className={`object-cover transition-opacity ${
              isLoading || hasError ? "opacity-0" : "opacity-100"
            }`}
            onLoad={() => setIsLoading(false)}
            onError={() => {
              setIsLoading(false);
              setHasError(true);
            }}
          />
        )}
      </button>

      {/* Actions: hover quick buttons on desktop, menu only (always shown) on touch */}
      {!selecting && (
        <div className="absolute top-1.5 right-1.5 z-10 flex gap-1 opacity-0 transition-opacity group-hover:opacity-100 focus-within:opacity-100 has-data-[state=open]:opacity-100 pointer-coarse:opacity-100">
          {currentSection === "gallery" ? (
            <Button
              variant="secondary"
              size="sm"
              className="h-7 w-7 p-0 pointer-coarse:hidden"
              onClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
                onMoveToSection(item.id, "featured");
              }}
              title="Move to featured"
              aria-label="Move to featured"
            >
              <Star className="h-3 w-3" />
            </Button>
          ) : (
            <Button
              variant="secondary"
              size="sm"
              className="h-7 w-7 p-0 pointer-coarse:hidden"
              onClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
                onMoveToSection(item.id, "gallery");
              }}
              title="Move to gallery"
              aria-label="Move to gallery"
            >
              <ImageIcon className="h-3 w-3" />
            </Button>
          )}
          <Button
            variant="secondary"
            size="sm"
            className="h-7 w-7 p-0 pointer-coarse:hidden"
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              onMove(item.id, "back");
            }}
            disabled={!canMoveBack}
            title="Move back"
            aria-label="Move back"
          >
            <ChevronLeft className="h-3 w-3" />
          </Button>
          <Button
            variant="secondary"
            size="sm"
            className="h-7 w-7 p-0 pointer-coarse:hidden"
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              onMove(item.id, "forward");
            }}
            disabled={!canMoveForward}
            title="Move forward"
            aria-label="Move forward"
          >
            <ChevronRight className="h-3 w-3" />
          </Button>
          <Button
            variant="secondary"
            size="sm"
            className="h-7 w-7 p-0 pointer-coarse:hidden"
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              onInfo(item);
            }}
            title="View info"
            aria-label="View info"
          >
            <Info className="h-3 w-3" />
          </Button>
          <Button
            variant="destructive"
            size="sm"
            className="h-7 w-7 p-0 pointer-coarse:hidden"
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              onDelete(item.id);
            }}
            disabled={isDeleting}
            title="Delete"
            aria-label="Delete"
          >
            {isDeleting ? (
              <Loader2 className="h-3 w-3 animate-spin" />
            ) : (
              <Trash2 className="h-3 w-3" />
            )}
          </Button>
          <MediaItemMenu
            item={item}
            currentSection={currentSection}
            canMoveBack={canMoveBack}
            canMoveForward={canMoveForward}
            onDelete={onDelete}
            onInfo={onInfo}
            onMove={onMove}
            onMoveToSection={onMoveToSection}
          />
        </div>
      )}

      {/* Credit and tagged artists, with the credit always shown while
          selecting so gaps stand out; file name on hover */}
      {(item.creditName ??
        selecting ??
        item.artists[0] ??
        item.fileUpload?.name) && (
        <div
          className={`pointer-events-none absolute right-0 bottom-0 left-0 bg-linear-to-t from-black/80 to-transparent p-2 transition-opacity ${
            item.creditName || selecting || item.artists.length > 0
              ? ""
              : "opacity-0 group-hover:opacity-100"
          }`}
        >
          {item.fileUpload?.name && (
            <p className="hidden truncate text-xs text-white/70 group-hover:block">
              {item.fileUpload.name}
            </p>
          )}
          {item.creditName ? (
            <p className="truncate text-xs text-white">{item.creditName}</p>
          ) : (
            selecting && (
              <p className="truncate text-xs text-amber-400">No credit</p>
            )
          )}
          {item.artists.length > 0 && (
            <p className="truncate text-xs text-white/70">
              With{" "}
              {item.artists.map((a) => a.artistProfile.displayName).join(", ")}
            </p>
          )}
        </div>
      )}
    </div>
  );
}

// Droppable section column
function MediaSection({
  section,
  title,
  description,
  items,
  mediaMap,
  hasChanges,
  onDelete,
  onInfo,
  onMove,
  onMoveToSection,
  deleteMediaId,
  isDeleting,
  selecting,
}: {
  section: Section;
  title: string;
  description: string;
  items: string[];
  mediaMap: Map<string, MediaItem>;
  hasChanges: boolean;
  onDelete: (id: string) => void;
  onInfo: (item: MediaItem) => void;
  onMove: (id: string, direction: MoveDirection) => void;
  onMoveToSection: (id: string, target: Section) => void;
  deleteMediaId: string | null;
  isDeleting: boolean;
  selecting: Selecting;
}) {
  const { setNodeRef, isOver } = useDroppable({
    id: section,
    data: {
      type: "section",
      section,
      accepts: ["media"],
    },
  });

  return (
    <Card
      ref={setNodeRef}
      className={`transition-all ${
        isOver ? "ring-primary ring-2 ring-offset-2" : ""
      } ${hasChanges ? "ring-2 ring-orange-500" : ""}`}
    >
      <CardHeader className="px-4 pb-3 sm:px-6">
        <div className="flex flex-wrap items-center gap-2">
          {section === "featured" ? (
            <span className="rounded bg-yellow-500/20 px-2 py-0.5 text-xs font-medium text-yellow-600">
              ★ Featured
            </span>
          ) : (
            <span className="bg-muted text-muted-foreground rounded px-2 py-0.5 text-xs font-medium">
              Gallery
            </span>
          )}
          <CardTitle className="text-lg">{title}</CardTitle>
          {hasChanges && (
            <span className="rounded bg-orange-500/20 px-2 py-0.5 text-xs font-medium text-orange-500">
              Unsaved
            </span>
          )}
        </div>
        <CardDescription>{description}</CardDescription>
      </CardHeader>
      <CardContent className="px-4 sm:px-6">
        <SortableContext items={items} strategy={rectSortingStrategy}>
          {items.length === 0 ? (
            <div
              className={`flex h-32 items-center justify-center rounded-lg border-2 border-dashed transition-colors ${
                isOver ? "border-primary bg-primary/5" : "border-muted"
              }`}
            >
              <p className="text-muted-foreground text-sm">
                {isOver
                  ? "Drop here"
                  : "Drag items here, or use an item's menu"}
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-3">
              {items.map((id, idx) => {
                const item = mediaMap.get(id);
                if (!item) return null;
                return (
                  <SortableMediaItem
                    key={id}
                    item={item}
                    onDelete={onDelete}
                    onInfo={onInfo}
                    onMove={onMove}
                    onMoveToSection={onMoveToSection}
                    currentSection={section}
                    canMoveBack={idx > 0}
                    canMoveForward={idx < items.length - 1}
                    isDeleting={isDeleting && deleteMediaId === id}
                    selecting={selecting}
                  />
                );
              })}
            </div>
          )}
        </SortableContext>
      </CardContent>
    </Card>
  );
}

export function GigMediaManager({
  gigId,
  media,
  lineUp,
  onRefetch,
}: GigMediaManagerProps) {
  // Build initial state from props
  const getInitialItems = (): SectionItems => ({
    featured: media
      .filter((m) => m.section === "featured")
      .sort((a, b) => a.sortOrder - b.sortOrder)
      .map((m) => m.id),
    gallery: media
      .filter((m) => m.section === "gallery")
      .sort((a, b) => a.sortOrder - b.sortOrder)
      .map((m) => m.id),
  });

  const [items, setItems] = useState<SectionItems>(getInitialItems);
  const [savedItems, setSavedItems] = useState<SectionItems>(getInitialItems);
  const [activeItem, setActiveItem] = useState<MediaItem | null>(null);

  // Build media map
  const mediaMap = useMemo(() => new Map(media.map((m) => [m.id, m])), [media]);

  // Reset items when media prop changes (after server sync)
  useEffect(() => {
    const newItems = getInitialItems();
    setItems(newItems);
    setSavedItems(newItems);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [media]);

  // Check if there are unsaved changes
  const hasChanges = useMemo(() => {
    return (
      JSON.stringify(items.featured) !== JSON.stringify(savedItems.featured) ||
      JSON.stringify(items.gallery) !== JSON.stringify(savedItems.gallery)
    );
  }, [items, savedItems]);

  const hasFeaturedChanges = useMemo(() => {
    return (
      JSON.stringify(items.featured) !== JSON.stringify(savedItems.featured)
    );
  }, [items.featured, savedItems.featured]);

  const hasGalleryChanges = useMemo(() => {
    return JSON.stringify(items.gallery) !== JSON.stringify(savedItems.gallery);
  }, [items.gallery, savedItems.gallery]);

  const [isUploadDialogOpen, setIsUploadDialogOpen] = useState(false);
  const [deleteMediaId, setDeleteMediaId] = useState<string | null>(null);
  const [pendingFiles, setPendingFiles] = useState<File[]>([]);
  const [uploadSection, setUploadSection] = useState<"featured" | "gallery">(
    "gallery",
  );
  const [infoMediaId, setInfoMediaId] = useState<string | null>(null);
  // Read live, so the details follow edits like a new credit.
  const infoMedia =
    (infoMediaId ? mediaMap.get(infoMediaId) : undefined) ?? null;
  const [viewerSelection, setViewerSelection] =
    useState<ViewerSelection | null>(null);
  const viewerMedia = media.map((item) => ({
    id: item.id,
    type: item.type === "video" ? ("video" as const) : ("photo" as const),
    src: getMediaDisplayUrl(item),
    download: getMediaDownloadUrl(item),
    alt:
      item.fileUpload?.name ??
      (item.type === "video" ? "Gig video" : "Gig photo"),
    credit: item.creditName
      ? { name: item.creditName, url: item.creditUrl }
      : undefined,
    artists: item.artists.map(({ artistProfile: a }) => ({
      name: a.displayName,
      href: a.isPublished ? `/@${a.handle}` : null,
    })),
  }));
  const [copiedUrl, setCopiedUrl] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [isSelectDialogOpen, setIsSelectDialogOpen] = useState(false);
  const [selectedUploads, setSelectedUploads] = useState<Set<string>>(
    new Set(),
  );
  const [selectSection, setSelectSection] = useState<"featured" | "gallery">(
    "gallery",
  );
  const [isAddingSelected, setIsAddingSelected] = useState(false);
  const [uploadWarnings, setUploadWarnings] = useState<string[]>([]);
  // Credit for every file added through the upload or "Select from Uploaded"
  // dialogs: a batch usually comes from one photographer.
  const [batchCredit, setBatchCredit] = useState(EMPTY_CREDIT);
  // The credit an upload batch started with, so edits mid-upload or before a
  // retry can't split one batch between two credits.
  const uploadCredit = useRef(EMPTY_CREDIT);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Select mode, for crediting many photos at once. Null when off.
  const [selected, setSelected] = useState<Set<string> | null>(null);
  const [selectAnchor, setSelectAnchor] = useState<string | null>(null);
  const [creditTarget, setCreditTarget] = useState<{
    ids: string[];
    initial: PhotoCreditInput;
  } | null>(null);
  // Media being tagged with artists. Ids, so the dialog reads live rows.
  const [tagIds, setTagIds] = useState<string[] | null>(null);
  const displayOrder = [...items.featured, ...items.gallery];

  const toggleSelected = (id: string, range: boolean) => {
    setSelected((prev) => {
      const next = new Set(prev);
      const from = selectAnchor ? displayOrder.indexOf(selectAnchor) : -1;
      const to = displayOrder.indexOf(id);
      if (range && from !== -1 && to !== -1) {
        const [lo, hi] = from < to ? [from, to] : [to, from];
        for (const rangeId of displayOrder.slice(lo, hi + 1)) next.add(rangeId);
      } else if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
    setSelectAnchor(id);
  };
  const selecting: Selecting = selected && {
    selected,
    onToggle: toggleSelected,
  };

  /** Opens the credit dialog, prefilled when every photo shares one credit. */
  const openCreditDialog = (ids: string[]) => {
    const credits = ids.flatMap((id) => {
      const item = mediaMap.get(id);
      return item ? [creditOf(item)] : [];
    });
    const first = credits[0];
    const shared =
      first &&
      credits.every((c) => c.name === first.name && c.url === first.url);
    setCreditTarget({ ids, initial: shared ? first : EMPTY_CREDIT });
  };

  const utils = api.useUtils();

  // Sensors for drag and drop
  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: {
        distance: 8,
      },
    }),
  );

  const addExistingMedia = api.gigs.addExistingMedia.useMutation({
    onSuccess: () => {
      onRefetch();
    },
  });

  // Bytes go straight to R2 through the shared uploader; each finished file is
  // then attached to the chosen section as a GigMedia row.
  const {
    upload,
    retry: retryUpload,
    items: uploadItems,
    isUploading,
    cancel: cancelUpload,
    reset: resetUploads,
    accept: uploadAccept,
  } = useUpload("gigMedia", {
    context: { gigId },
    onFileComplete: async (file) => {
      if (file.isDuplicate) {
        setUploadWarnings((prev) => [
          ...prev,
          `"${file.name}" was already uploaded to this gig — the existing file was reused.`,
        ]);
      }
      await addExistingMedia.mutateAsync({
        gigId,
        fileUploadId: file.id,
        section: uploadSection,
        credit: uploadCredit.current,
      });
    },
    onError: (message) => toast.error(message),
  });

  const deleteMedia = api.gigs.deleteMedia.useMutation({
    onSuccess: () => {
      setDeleteMediaId(null);
      onRefetch();
    },
  });

  const reorderMedia = api.gigs.reorderMedia.useMutation();
  const moveToSection = api.gigs.moveMediaToSection.useMutation();

  // Query for available uploads (only fetch when dialog is open)
  const {
    data: availableUploads,
    isLoading: isLoadingUploads,
    refetch: refetchUploads,
  } = api.gigs.getAvailableUploads.useQuery(
    { gigId },
    { enabled: isSelectDialogOpen },
  );

  // Find which section an item is in
  const findSection = (id: string): "featured" | "gallery" | null => {
    if (items.featured.includes(id)) return "featured";
    if (items.gallery.includes(id)) return "gallery";
    return null;
  };

  const handleDragStart = (event: DragStartEvent) => {
    const { active } = event;
    const item = mediaMap.get(active.id as string);
    if (item) {
      setActiveItem(item);
    }
  };

  const handleDragOver = (event: DragOverEvent) => {
    const { active, over } = event;
    if (!over) return;

    const activeId = active.id as string;
    const overId = over.id as string;

    const activeSection = findSection(activeId);
    let overSection: "featured" | "gallery" | null = null;

    // Check if dropping on a section directly
    if (overId === "featured" || overId === "gallery") {
      overSection = overId;
    } else {
      overSection = findSection(overId);
    }

    if (!activeSection || !overSection) return;

    // Moving between sections
    if (activeSection !== overSection) {
      setItems((prev) => {
        const activeItems = [...prev[activeSection]];
        const overItems = [...prev[overSection ?? "gallery"]];

        const activeIndex = activeItems.indexOf(activeId);
        activeItems.splice(activeIndex, 1);

        // Find insert position
        let insertIndex = overItems.length;
        if (overId !== overSection) {
          const overIndex = overItems.indexOf(overId);
          if (overIndex !== -1) {
            insertIndex = overIndex;
          }
        }

        overItems.splice(insertIndex, 0, activeId);

        return {
          ...prev,
          [activeSection]: activeItems,
          [overSection ?? "gallery"]: overItems,
        };
      });
    }
  };

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    setActiveItem(null);

    if (!over) return;

    const activeId = active.id as string;
    const overId = over.id as string;

    if (activeId === overId) return;

    const activeSection = findSection(activeId);
    let overSection: "featured" | "gallery" | null = null;

    if (overId === "featured" || overId === "gallery") {
      overSection = overId;
    } else {
      overSection = findSection(overId);
    }

    if (!activeSection || !overSection) return;

    // Reorder within same section
    if (activeSection === overSection && overId !== overSection) {
      setItems((prev) => {
        const sectionItems = [...prev[activeSection]];
        const oldIndex = sectionItems.indexOf(activeId);
        const newIndex = sectionItems.indexOf(overId);

        if (oldIndex !== -1 && newIndex !== -1) {
          return {
            ...prev,
            [activeSection]: arrayMove(sectionItems, oldIndex, newIndex),
          };
        }
        return prev;
      });
    }
  };

  const handleDragCancel = () => {
    setActiveItem(null);
  };

  const handleMoveInSection = (mediaId: string, direction: MoveDirection) => {
    const section = findSection(mediaId);
    if (!section) return;

    setItems((prev) => {
      const list = [...prev[section]];
      const from = list.indexOf(mediaId);
      if (from === -1) return prev;

      const to = {
        start: 0,
        back: from - 1,
        forward: from + 1,
        end: list.length - 1,
      }[direction];
      if (to < 0 || to >= list.length || to === from) return prev;

      return {
        ...prev,
        [section]: arrayMove(list, from, to),
      };
    });
  };

  const handleMoveToSection = (mediaId: string, target: Section) => {
    const from = findSection(mediaId);
    if (!from) return;
    if (from === target) return;

    setItems((prev) => {
      const nextFeatured = prev.featured.filter((id) => id !== mediaId);
      const nextGallery = prev.gallery.filter((id) => id !== mediaId);

      if (target === "featured") {
        // Put at the start of featured
        return { featured: [mediaId, ...nextFeatured], gallery: nextGallery };
      }

      // Put at the start of gallery
      return { featured: nextFeatured, gallery: [mediaId, ...nextGallery] };
    });
  };

  // Save changes to server
  const handleSaveChanges = async () => {
    setIsSaving(true);
    try {
      const promises: Promise<unknown>[] = [];

      // Check for items that moved between sections
      for (const id of items.featured) {
        if (savedItems.gallery.includes(id)) {
          // Item moved from gallery to featured
          promises.push(
            moveToSection.mutateAsync({
              mediaId: id,
              targetSection: "featured",
              targetIndex: items.featured.indexOf(id),
            }),
          );
        }
      }

      for (const id of items.gallery) {
        if (savedItems.featured.includes(id)) {
          // Item moved from featured to gallery
          promises.push(
            moveToSection.mutateAsync({
              mediaId: id,
              targetSection: "gallery",
              targetIndex: items.gallery.indexOf(id),
            }),
          );
        }
      }

      // Wait for section moves first
      await Promise.all(promises);

      // Then update order for each section
      const reorderPromises: Promise<unknown>[] = [];

      if (hasFeaturedChanges && items.featured.length > 0) {
        reorderPromises.push(
          reorderMedia.mutateAsync({
            gigId,
            section: "featured",
            mediaIds: items.featured,
          }),
        );
      }

      if (hasGalleryChanges && items.gallery.length > 0) {
        reorderPromises.push(
          reorderMedia.mutateAsync({
            gigId,
            section: "gallery",
            mediaIds: items.gallery,
          }),
        );
      }

      await Promise.all(reorderPromises);

      // Update saved state
      setSavedItems({ ...items });
      onRefetch();
    } catch (error) {
      console.error("Failed to save changes:", error);
    } finally {
      setIsSaving(false);
    }
  };

  // Discard changes
  const handleDiscardChanges = () => {
    setItems({ ...savedItems });
  };

  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []);
    if (files.length > 0) {
      setPendingFiles(files);
      setIsUploadDialogOpen(true);
    }
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  };

  const handleUpload = async () => {
    if (pendingFiles.length === 0) return;
    uploadCredit.current = batchCredit;

    resetUploads();
    setUploadWarnings([]);

    const attempted = pendingFiles.length;
    const uploaded = await upload(pendingFiles);

    setPendingFiles([]);
    if (uploaded.length > 0) {
      await utils.gigs.getById.invalidate({ id: gigId });
      onRefetch();
    }
    // Stay open when anything failed, so the failed rows keep their Retry
    // button instead of the dialog closing out from under them.
    if (uploaded.length === attempted) {
      setIsUploadDialogOpen(false);
    }
  };

  const handleRetryUpload = async (itemId: string) => {
    const uploaded = await retryUpload(itemId);
    if (uploaded.length > 0) {
      await utils.gigs.getById.invalidate({ id: gigId });
      onRefetch();
    }
  };

  const handleDelete = (mediaId: string) => {
    setDeleteMediaId(mediaId);
  };

  const confirmDelete = () => {
    if (deleteMediaId) {
      deleteMedia.mutate({ id: deleteMediaId, deleteFile: true });
    }
  };

  const handleInfo = (item: MediaItem) => {
    setInfoMediaId(item.id);
    setCopiedUrl(false);
  };

  const handleCopyUrl = async (url: string) => {
    await navigator.clipboard.writeText(url);
    setCopiedUrl(true);
    setTimeout(() => setCopiedUrl(false), 2000);
  };

  const handleOpenSelectDialog = () => {
    setSelectedUploads(new Set());
    setIsSelectDialogOpen(true);
    void refetchUploads();
  };

  const handleToggleUploadSelection = (id: string) => {
    setSelectedUploads((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  };

  const handleAddSelectedUploads = async () => {
    if (selectedUploads.size === 0) return;

    setIsAddingSelected(true);
    try {
      for (const fileUploadId of selectedUploads) {
        await addExistingMedia.mutateAsync({
          gigId,
          fileUploadId,
          section: selectSection,
          credit: batchCredit,
        });
      }
      setSelectedUploads(new Set());
      setIsSelectDialogOpen(false);
      await utils.gigs.getById.invalidate({ id: gigId });
    } catch (error) {
      console.error("Failed to add selected media:", error);
    } finally {
      setIsAddingSelected(false);
    }
  };

  const formatFileSize = (bytes: number) => {
    if (bytes === 0) return "0 Bytes";
    const k = 1024;
    const sizes = ["Bytes", "KB", "MB", "GB"];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + " " + sizes[i];
  };

  const formatUploaded = (date: Date | string) =>
    formatDateTime(typeof date === "string" ? new Date(date) : date);

  return (
    <div className="space-y-6">
      {/* Upload Button & Save Controls */}
      <div className="flex flex-wrap items-center gap-4">
        <input
          ref={fileInputRef}
          type="file"
          multiple
          accept={uploadAccept}
          className="hidden"
          onChange={handleFileSelect}
        />
        <Button
          className="pointer-coarse:h-10"
          onClick={() => fileInputRef.current?.click()}
        >
          <Upload className="mr-2 h-4 w-4" />
          Upload Media
        </Button>
        <Button
          variant="outline"
          className="pointer-coarse:h-10"
          onClick={handleOpenSelectDialog}
        >
          <FolderOpen className="mr-2 h-4 w-4" />
          Select from Uploaded
        </Button>
        <Button
          variant={selected ? "default" : "outline"}
          className="pointer-coarse:h-10"
          disabled={!selected && (hasChanges || media.length === 0)}
          title={hasChanges ? "Save or discard the new order first" : undefined}
          onClick={() => {
            setSelected(selected ? null : new Set());
            setSelectAnchor(null);
          }}
        >
          <SquareCheck className="mr-2 h-4 w-4" />
          {selected ? "Done selecting" : "Select"}
        </Button>

        <p className="text-muted-foreground text-sm">
          {selected ? (
            "Click photos to select them, shift-click to select a range, then set who captured them."
          ) : (
            <>
              Drag the grip to reorder or move between Featured and Gallery, or
              use the{" "}
              <MoreHorizontal className="inline h-4 w-4 align-text-bottom" />{" "}
              menu on each item.
            </>
          )}
        </p>
      </div>

      {/* DnD Sections */}
      <DndContext
        sensors={sensors}
        collisionDetection={closestCenter}
        onDragStart={handleDragStart}
        onDragOver={handleDragOver}
        onDragEnd={handleDragEnd}
        onDragCancel={handleDragCancel}
        modifiers={[restrictToWindowEdges]}
        measuring={{
          droppable: {
            strategy: MeasuringStrategy.Always,
          },
        }}
      >
        <div className="grid gap-6 lg:grid-cols-1">
          <MediaSection
            section="featured"
            title="Featured Media"
            description="Highlighted media shown prominently on the gig page"
            items={items.featured}
            mediaMap={mediaMap}
            hasChanges={hasFeaturedChanges}
            onDelete={handleDelete}
            onInfo={handleInfo}
            onMove={handleMoveInSection}
            onMoveToSection={handleMoveToSection}
            deleteMediaId={deleteMediaId}
            isDeleting={deleteMedia.isPending}
            selecting={selecting}
          />

          <MediaSection
            section="gallery"
            title="Gallery"
            description="Additional media shown in the gallery section"
            items={items.gallery}
            mediaMap={mediaMap}
            hasChanges={hasGalleryChanges}
            onDelete={handleDelete}
            onInfo={handleInfo}
            onMove={handleMoveInSection}
            onMoveToSection={handleMoveToSection}
            deleteMediaId={deleteMediaId}
            isDeleting={deleteMedia.isPending}
            selecting={selecting}
          />
        </div>

        <DragOverlay modifiers={[restrictToWindowEdges]}>
          {activeItem && (
            <SortableMediaItem
              item={activeItem}
              onDelete={handleDelete}
              onInfo={handleInfo}
              onMove={() => {
                // no-op in drag overlay
              }}
              onMoveToSection={() => {
                // no-op in drag overlay
              }}
              currentSection="gallery"
              canMoveBack={false}
              canMoveForward={false}
              isDeleting={false}
              isDragOverlay
            />
          )}
        </DragOverlay>
      </DndContext>

      {/* Select mode actions, stuck to the bottom like the unsaved bar. */}
      {selected && (
        <div className="bg-background border-primary sticky bottom-3 z-20 flex flex-wrap items-center gap-2 rounded-lg border-2 p-3 shadow-lg">
          <p className="mr-auto font-medium">{selected.size} selected</p>
          <Button
            variant="outline"
            size="sm"
            onClick={() => setSelected(new Set(displayOrder))}
          >
            Select all
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() =>
              setSelected(
                new Set(
                  displayOrder.filter((id) => !mediaMap.get(id)?.creditName),
                ),
              )
            }
          >
            Select uncredited
          </Button>
          <Button
            variant="outline"
            size="sm"
            disabled={selected.size === 0}
            onClick={() => setSelected(new Set())}
          >
            Clear
          </Button>
          <Button
            size="sm"
            disabled={selected.size === 0}
            onClick={() => openCreditDialog([...selected])}
          >
            <Tag className="mr-2 h-4 w-4" />
            Set credit
          </Button>
          <Button
            size="sm"
            disabled={selected.size === 0}
            onClick={() => setTagIds([...selected])}
          >
            <Users className="mr-2 h-4 w-4" />
            Tag artists
          </Button>
        </div>
      )}

      <ArtistTagDialog
        media={
          tagIds?.flatMap((id) => {
            const item = mediaMap.get(id);
            return item ? [item] : [];
          }) ?? null
        }
        lineUp={lineUp}
        onClose={() => setTagIds(null)}
        onChanged={onRefetch}
      />

      <CreditDialog
        ids={creditTarget?.ids ?? null}
        initial={creditTarget?.initial ?? EMPTY_CREDIT}
        onClose={() => setCreditTarget(null)}
        onSaved={() => {
          setSelected((prev) => prev && new Set());
          onRefetch();
        }}
      />

      {/* Unsaved order: sticks to the bottom of the screen while the sections
          are in view, so Save is reachable after reordering far down a list. */}
      {hasChanges && (
        <div className="bg-background sticky bottom-3 z-20 flex flex-wrap items-center gap-3 rounded-lg border-2 border-orange-500 p-3 shadow-lg">
          <div className="min-w-0 flex-1">
            <p className="font-medium text-orange-500">Unsaved changes</p>
            <p className="text-muted-foreground hidden text-sm sm:block">
              You have rearranged media items. Save to keep the new order.
            </p>
          </div>
          <Button
            variant="outline"
            className="pointer-coarse:h-10"
            onClick={handleDiscardChanges}
            disabled={isSaving}
          >
            <RotateCcw className="mr-2 h-4 w-4" />
            Discard
          </Button>
          <Button
            onClick={handleSaveChanges}
            disabled={isSaving}
            className="bg-orange-600 hover:bg-orange-700 pointer-coarse:h-10"
          >
            {isSaving ? (
              <Loader2 className="mr-2 h-4 w-4 animate-spin" />
            ) : (
              <Save className="mr-2 h-4 w-4" />
            )}
            Save Changes
          </Button>
        </div>
      )}

      {/* Upload Dialog */}
      <Dialog open={isUploadDialogOpen} onOpenChange={setIsUploadDialogOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Upload Media</DialogTitle>
            <DialogDescription>
              Upload {pendingFiles.length} file
              {pendingFiles.length !== 1 ? "s" : ""} to the gig
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4">
            {/* File Preview */}
            <div className="grid max-h-60 gap-2 overflow-y-auto rounded-lg border p-2">
              {pendingFiles.map((file, i) => (
                <div
                  key={i}
                  className="bg-muted/50 flex items-center gap-3 rounded p-2"
                >
                  {file.type.startsWith("image/") ? (
                    <ImageIcon className="text-muted-foreground h-5 w-5" />
                  ) : (
                    <Film className="text-muted-foreground h-5 w-5" />
                  )}
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium">{file.name}</p>
                    <p className="text-muted-foreground text-xs">
                      {(file.size / 1024 / 1024).toFixed(2)} MB
                    </p>
                  </div>
                  <Button
                    variant="ghost"
                    size="sm"
                    className="h-6 w-6 p-0 pointer-coarse:h-10 pointer-coarse:w-10"
                    aria-label={`Remove ${file.name}`}
                    onClick={() =>
                      setPendingFiles((files) =>
                        files.filter((_, idx) => idx !== i),
                      )
                    }
                  >
                    <X className="h-3 w-3" />
                  </Button>
                </div>
              ))}
            </div>

            {/* Section Selection */}
            <div className="flex flex-col gap-2">
              <Label>Upload to section</Label>
              <div className="flex gap-2">
                <Button
                  variant={uploadSection === "featured" ? "default" : "outline"}
                  size="sm"
                  onClick={() => setUploadSection("featured")}
                >
                  ★ Featured
                </Button>
                <Button
                  variant={uploadSection === "gallery" ? "default" : "outline"}
                  size="sm"
                  onClick={() => setUploadSection("gallery")}
                >
                  Gallery
                </Button>
              </div>
            </div>

            <CreditFields
              value={batchCredit}
              onChange={setBatchCredit}
              idPrefix="upload-credit"
            />

            {/* Upload Progress */}
            <UploadProgressList
              items={uploadItems}
              onCancel={cancelUpload}
              onRetry={(id) => void handleRetryUpload(id)}
              className="max-h-52 overflow-y-auto"
            />

            {/* Actions */}
            <div className="flex justify-end gap-2">
              <Button
                variant="outline"
                onClick={() => {
                  setPendingFiles([]);
                  setIsUploadDialogOpen(false);
                }}
                disabled={isUploading}
              >
                Cancel
              </Button>
              <Button
                onClick={handleUpload}
                disabled={
                  isUploading ||
                  pendingFiles.length === 0 ||
                  creditErrors(batchCredit).any
                }
              >
                {isUploading ? (
                  <>
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    Uploading...
                  </>
                ) : (
                  <>
                    <Upload className="mr-2 h-4 w-4" />
                    Upload {pendingFiles.length} file
                    {pendingFiles.length !== 1 ? "s" : ""}
                  </>
                )}
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* Delete Confirmation Dialog */}
      <AlertDialog
        open={!!deleteMediaId}
        onOpenChange={(open) => !open && setDeleteMediaId(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete Media</AlertDialogTitle>
            <AlertDialogDescription>
              Are you sure you want to delete this media? This action cannot be
              undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleteMedia.isPending}>
              Cancel
            </AlertDialogCancel>
            <AlertDialogAction
              onClick={confirmDelete}
              disabled={deleteMedia.isPending}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              {deleteMedia.isPending ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  Deleting...
                </>
              ) : (
                "Delete"
              )}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Media Info Dialog */}
      <Dialog
        open={!!infoMedia}
        onOpenChange={(open) => {
          if (!open) {
            setInfoMediaId(null);
            setViewerSelection(null);
          }
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              {infoMedia?.type === "video" ? (
                <Film className="h-5 w-5" />
              ) : (
                <ImageIcon className="h-5 w-5" />
              )}
              Media Details
            </DialogTitle>
            <DialogDescription>
              Information about this media file
            </DialogDescription>
          </DialogHeader>

          {infoMedia && (
            <DialogBody className="space-y-3">
              {/* Preview */}
              {infoMedia.type === "video" ? (
                <VideoPlayer
                  key={infoMedia.id}
                  src={getMediaDisplayUrl(infoMedia)}
                  label={infoMedia.fileUpload?.name ?? "Gig video"}
                  suspended={viewerSelection !== null}
                  className="rounded-lg border"
                  onExpand={(playback) =>
                    setViewerSelection({
                      index: media.findIndex(
                        (item) => item.id === infoMedia.id,
                      ),
                      playback,
                    })
                  }
                />
              ) : (
                <div className="bg-muted relative aspect-video w-full overflow-hidden rounded-lg border">
                  <Image
                    src={getMediaDisplayUrl(infoMedia)}
                    alt={infoMedia.fileUpload?.name ?? "Media preview"}
                    fill
                    sizes="30vw"
                    className="object-contain"
                  />
                </div>
              )}

              {/* Info Grid */}
              <div className="grid gap-2 text-sm">
                {/* File Name */}
                <div className="bg-muted/50 rounded-lg p-2.5">
                  <p className="text-muted-foreground text-xs font-medium uppercase">
                    Name
                  </p>
                  <p className="text-sm font-medium break-all">
                    {infoMedia.fileUpload?.name ?? "Unknown"}
                  </p>
                </div>

                {/* Dimensions, Size & Type */}
                <div className="grid grid-cols-2 gap-2">
                  {infoMedia.fileUpload?.width &&
                    infoMedia.fileUpload?.height && (
                      <div className="bg-muted/50 rounded-lg p-2.5">
                        <p className="text-muted-foreground text-xs font-medium uppercase">
                          Dimensions
                        </p>
                        <p className="text-sm font-medium">
                          {infoMedia.fileUpload.width} ×{" "}
                          {infoMedia.fileUpload.height}
                        </p>
                      </div>
                    )}
                  <div className="bg-muted/50 rounded-lg p-2.5">
                    <p className="text-muted-foreground text-xs font-medium uppercase">
                      Size
                    </p>
                    <p className="text-sm font-medium">
                      {infoMedia.fileUpload?.size
                        ? formatFileSize(infoMedia.fileUpload.size)
                        : "Unknown"}
                    </p>
                  </div>
                  <div className="bg-muted/50 rounded-lg p-2.5">
                    <p className="text-muted-foreground text-xs font-medium uppercase">
                      Type
                    </p>
                    <p className="text-sm font-medium">
                      {infoMedia.fileUpload?.mimeType ?? infoMedia.type}
                    </p>
                  </div>
                  <div className="bg-muted/50 rounded-lg p-2.5">
                    <p className="text-muted-foreground text-xs font-medium uppercase">
                      Uploaded
                    </p>
                    <p className="text-sm font-medium">
                      {infoMedia.fileUpload?.createdAt
                        ? formatUploaded(infoMedia.fileUpload.createdAt)
                        : "Unknown"}
                    </p>
                  </div>
                </div>

                {/* Uploaded By */}
                {infoMedia.fileUpload?.uploadedBy && (
                  <div className="bg-muted/50 rounded-lg p-2.5">
                    <p className="text-muted-foreground text-xs font-medium uppercase">
                      Uploaded By
                    </p>
                    <p className="text-sm font-medium">
                      {infoMedia.fileUpload.uploadedBy.name}
                    </p>
                    <p className="text-muted-foreground text-xs">
                      {infoMedia.fileUpload.uploadedBy.email}
                    </p>
                  </div>
                )}

                {/* Credit */}
                <div className="bg-muted/50 flex items-center gap-2 rounded-lg p-2.5">
                  <div className="min-w-0 flex-1">
                    <p className="text-muted-foreground text-xs font-medium uppercase">
                      Captured by
                    </p>
                    <p className="truncate text-sm font-medium">
                      {infoMedia.creditName ?? "No credit"}
                    </p>
                    {infoMedia.creditUrl && (
                      <a
                        href={infoMedia.creditUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-muted-foreground block truncate text-xs underline"
                      >
                        {infoMedia.creditUrl}
                      </a>
                    )}
                  </div>
                  <Button
                    variant="outline"
                    size="sm"
                    className="pointer-coarse:h-10"
                    onClick={() => openCreditDialog([infoMedia.id])}
                  >
                    Edit
                  </Button>
                </div>

                {/* Tagged artists */}
                <div className="bg-muted/50 flex items-center gap-2 rounded-lg p-2.5">
                  <div className="min-w-0 flex-1">
                    <p className="text-muted-foreground text-xs font-medium uppercase">
                      Artists
                    </p>
                    <p className="text-sm font-medium">
                      {infoMedia.artists.length > 0
                        ? infoMedia.artists
                            .map((a) => a.artistProfile.displayName)
                            .join(", ")
                        : "None tagged"}
                    </p>
                  </div>
                  <Button
                    variant="outline"
                    size="sm"
                    className="pointer-coarse:h-10"
                    onClick={() => setTagIds([infoMedia.id])}
                  >
                    Edit
                  </Button>
                </div>

                {/* URL */}
                <div className="bg-muted/50 rounded-lg p-2.5">
                  <p className="text-muted-foreground text-xs font-medium uppercase">
                    URL
                  </p>
                  <div className="mt-1 flex items-center gap-2">
                    <code className="bg-background min-w-0 flex-1 rounded px-2 py-1 text-xs break-all">
                      {getMediaDisplayUrl(infoMedia)}
                    </code>
                    <Button
                      variant="outline"
                      size="sm"
                      className="h-7 w-7 shrink-0 p-0 pointer-coarse:h-10 pointer-coarse:w-10"
                      onClick={() =>
                        handleCopyUrl(getMediaDisplayUrl(infoMedia))
                      }
                    >
                      {copiedUrl ? (
                        <Check className="h-3 w-3 text-green-500" />
                      ) : (
                        <Copy className="h-3 w-3" />
                      )}
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      className="h-7 w-7 shrink-0 p-0 pointer-coarse:h-10 pointer-coarse:w-10"
                      asChild
                    >
                      <a
                        href={getMediaDisplayUrl(infoMedia)}
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        <ExternalLink className="h-3 w-3" />
                      </a>
                    </Button>
                  </div>
                </div>

                {/* Section & Sort Order */}
                <div className="grid grid-cols-2 gap-2">
                  <div className="bg-muted/50 rounded-lg p-2.5">
                    <p className="text-muted-foreground text-xs font-medium uppercase">
                      Section
                    </p>
                    <p className="text-sm font-medium capitalize">
                      {infoMedia.section}
                    </p>
                  </div>
                  <div className="bg-muted/50 rounded-lg p-2.5">
                    <p className="text-muted-foreground text-xs font-medium uppercase">
                      Sort Order
                    </p>
                    <p className="text-sm font-medium">{infoMedia.sortOrder}</p>
                  </div>
                </div>
              </div>
            </DialogBody>
          )}
          <MediaViewer
            media={viewerMedia}
            selection={viewerSelection}
            onSelectionChange={setViewerSelection}
          />
        </DialogContent>
      </Dialog>

      {/* Select from Uploaded Dialog */}
      <Dialog open={isSelectDialogOpen} onOpenChange={setIsSelectDialogOpen}>
        <DialogContent className="max-w-4xl">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <FolderOpen className="h-5 w-5" />
              Select from Uploaded Media
            </DialogTitle>
            <DialogDescription>
              Choose media files that have already been uploaded to add to this
              gig
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4">
            {/* Section Selection */}
            <div className="flex flex-col gap-2">
              <Label>Add to section</Label>
              <div className="flex gap-2">
                <Button
                  variant={selectSection === "featured" ? "default" : "outline"}
                  size="sm"
                  onClick={() => setSelectSection("featured")}
                >
                  ★ Featured
                </Button>
                <Button
                  variant={selectSection === "gallery" ? "default" : "outline"}
                  size="sm"
                  onClick={() => setSelectSection("gallery")}
                >
                  Gallery
                </Button>
              </div>
            </div>

            {/* Media Grid */}
            <div className="max-h-[50vh] overflow-y-auto rounded-lg border p-2">
              {isLoadingUploads ? (
                <div className="flex h-32 items-center justify-center">
                  <Loader2 className="text-muted-foreground h-6 w-6 animate-spin" />
                </div>
              ) : !availableUploads || availableUploads.length === 0 ? (
                <div className="text-muted-foreground flex h-32 flex-col items-center justify-center gap-2">
                  <ImageIcon className="h-8 w-8" />
                  <p className="text-sm">No available media files found</p>
                  <p className="text-xs">
                    All uploaded media is already added to this gig
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-4">
                  {availableUploads.map((upload) => {
                    const isSelected = selectedUploads.has(upload.id);
                    const isVideo = upload.mimeType.startsWith("video/");
                    return (
                      <button
                        key={upload.id}
                        type="button"
                        onClick={() => handleToggleUploadSelection(upload.id)}
                        className={`group bg-muted relative aspect-video overflow-hidden rounded-lg border-2 transition-all ${
                          isSelected
                            ? "border-primary ring-primary/20 ring-2"
                            : "hover:border-muted-foreground/30 border-transparent"
                        }`}
                      >
                        {/* Selection indicator */}
                        <div
                          className={`absolute top-2 right-2 z-10 flex h-6 w-6 items-center justify-center rounded-full transition-all ${
                            isSelected
                              ? "bg-primary text-primary-foreground"
                              : "bg-black/50 text-white opacity-0 group-hover:opacity-100 pointer-coarse:opacity-100"
                          }`}
                        >
                          {isSelected ? (
                            <CheckCircle2 className="h-4 w-4" />
                          ) : (
                            <div className="h-3 w-3 rounded-full border-2 border-white" />
                          )}
                        </div>

                        {/* Video indicator */}
                        {isVideo && (
                          <div className="absolute bottom-2 left-2 z-10 rounded bg-black/60 px-2 py-1">
                            <Film className="h-3 w-3 text-white" />
                          </div>
                        )}

                        {/* Preview */}
                        {isVideo ? (
                          <video
                            src={upload.url}
                            className="h-full w-full bg-black object-contain"
                            muted
                            playsInline
                            preload="metadata"
                          />
                        ) : (
                          <Image
                            src={upload.url}
                            alt={upload.name}
                            fill
                            sizes="200px"
                            className="object-cover"
                          />
                        )}

                        {/* File name tooltip */}
                        <div className="absolute right-0 bottom-0 left-0 bg-linear-to-t from-black/80 to-transparent p-2 opacity-0 transition-opacity group-hover:opacity-100">
                          <p className="truncate text-xs text-white">
                            {upload.name}
                          </p>
                          <p className="text-xs text-white/70">
                            {formatFileSize(upload.size)}
                          </p>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Selected count */}
            {selectedUploads.size > 0 && (
              <div className="bg-primary/10 flex items-center gap-2 rounded-lg p-3">
                <CheckCircle2 className="text-primary h-4 w-4" />
                <span className="text-sm font-medium">
                  {selectedUploads.size} file
                  {selectedUploads.size !== 1 ? "s" : ""} selected
                </span>
              </div>
            )}

            <CreditFields
              value={batchCredit}
              onChange={setBatchCredit}
              idPrefix="select-credit"
            />

            {/* Actions */}
            <div className="flex justify-end gap-2">
              <Button
                variant="outline"
                onClick={() => {
                  setSelectedUploads(new Set());
                  setIsSelectDialogOpen(false);
                }}
                disabled={isAddingSelected}
              >
                Cancel
              </Button>
              <Button
                onClick={handleAddSelectedUploads}
                disabled={
                  isAddingSelected ||
                  selectedUploads.size === 0 ||
                  creditErrors(batchCredit).any
                }
              >
                {isAddingSelected ? (
                  <>
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    Adding...
                  </>
                ) : (
                  <>
                    <Check className="mr-2 h-4 w-4" />
                    Add {selectedUploads.size > 0
                      ? selectedUploads.size
                      : ""}{" "}
                    Selected
                  </>
                )}
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* Duplicate Warnings Dialog */}
      <AlertDialog
        open={uploadWarnings.length > 0}
        onOpenChange={(open) => !open && setUploadWarnings([])}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle className="flex items-center gap-2">
              <AlertTriangle className="h-5 w-5 text-yellow-500" />
              Duplicate Files Detected
            </AlertDialogTitle>
            <AlertDialogDescription asChild>
              <div className="space-y-2">
                <p>
                  {uploadWarnings.length === 1
                    ? "The following file was already uploaded and was skipped:"
                    : `The following ${uploadWarnings.length} files were already uploaded and were skipped:`}
                </p>
                <ul className="bg-muted max-h-40 space-y-1 overflow-y-auto rounded-lg p-3">
                  {uploadWarnings.map((warning, index) => (
                    <li key={index} className="text-sm">
                      • {warning}
                    </li>
                  ))}
                </ul>
                <p className="text-sm">
                  Use “Select from uploaded” to add existing files to this gig.
                </p>
              </div>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogAction onClick={() => setUploadWarnings([])}>
              Got it
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
