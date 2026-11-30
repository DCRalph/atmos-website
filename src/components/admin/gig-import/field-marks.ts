import type {
  ExtractionField,
  GigExtraction,
} from "~/lib/gig-import/extraction";
import type { CaptionMark } from "~/lib/gig-import/highlight";

/**
 * Which fields get a colour in the caption, and which colour. Chart tokens,
 * so the marks hold up in Light and Dark; the caption text itself stays
 * foreground.
 *
 * Only the fields worth tracing back to a line are here. Marking all ten would
 * turn the caption into a rainbow and stop any single highlight meaning
 * anything, so the long prose fields, the tags and the mode are deliberately
 * left plain — they are summaries of the whole post rather than readings of one
 * line in it.
 */
export const MARKED_FIELDS = {
  title: {
    label: "Title",
    /** `mark` underlines the caption run; `chip` rings the marker beside the field. */
    mark: "decoration-chart-1",
    chip: "ring-chart-1",
  },
  venue: {
    label: "Venue",
    mark: "decoration-chart-2",
    chip: "ring-chart-2",
  },
  startsAt: {
    label: "Starts",
    mark: "decoration-chart-3",
    chip: "ring-chart-3",
  },
  endsAt: {
    label: "Ends",
    mark: "decoration-chart-4",
    chip: "ring-chart-4",
  },
  ticketUrl: {
    label: "Ticket link",
    mark: "decoration-chart-5",
    chip: "ring-chart-5",
  },
  lineUp: {
    label: "Line-up",
    mark: "decoration-foreground",
    chip: "ring-foreground",
  },
} as const satisfies Partial<
  Record<ExtractionField, { label: string; mark: string; chip: string }>
>;

export type MarkedField = keyof typeof MARKED_FIELDS;

export const MARKED_FIELD_ORDER = Object.keys(MARKED_FIELDS) as MarkedField[];

/** The number shown on a highlight, so a run and a field can be matched up. */
export const markerNumber = (field: MarkedField): number =>
  MARKED_FIELD_ORDER.indexOf(field) + 1;

/** Every quote worth highlighting, in the order the fields are listed. */
export function captionMarks(
  extraction: GigExtraction,
): CaptionMark<MarkedField>[] {
  return MARKED_FIELD_ORDER.map((field) => ({
    field,
    quote: extraction[field].quote,
  }));
}
