import { venueMapsUrl } from "~/lib/venue";

/**
 * Tags in rich text: a link to an artist profile or a venue. A tag is an
 * ordinary link node whose `title` names what it points at
 * (`tag:artist:<id>`), so it is made, edited and removed through the same link
 * dialog and toolbar as any other link. `@` in the editor is a shortcut to one.
 *
 * The stored `url` is only a snapshot. `resolveLinkTags` in
 * `~/server/link-tags.ts` sets it from the current row when a page is read,
 * and turns a tag whose artist is unpublished or gone back into plain text.
 */

export const TAG_KINDS = ["artist", "venue"] as const;
export type TagKind = (typeof TAG_KINDS)[number];
export type LinkTag = { kind: TagKind; id: string };

export const TAG_KIND_LABEL: Record<TagKind, string> = {
  artist: "Artist",
  venue: "Venue",
};

export const isTagKind = (value: unknown): value is TagKind =>
  TAG_KINDS.some((kind) => kind === value);

export const tagTitle = ({ kind, id }: LinkTag) => `tag:${kind}:${id}`;

/** The tag a link's title marks, or null for an ordinary link. */
export function parseTagTitle(
  title: string | null | undefined,
): LinkTag | null {
  const [prefix, kind, id] = title?.split(":") ?? [];
  return prefix === "tag" && isTagKind(kind) && id ? { kind, id } : null;
}

/**
 * Where a tag links, from a picker option (`pickers.artistProfiles` describes
 * an artist as `@handle`, `pickers.venues` a venue by its address).
 */
export function tagHref(
  kind: TagKind,
  option: { label: string; description?: string },
): string {
  return kind === "artist"
    ? `/${option.description ?? ""}`
    : venueMapsUrl({ name: option.label, address: option.description ?? null });
}

type JsonNode = Record<string, unknown>;

const isJsonNode = (value: unknown): value is JsonNode =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const tagOf = (node: JsonNode): LinkTag | null =>
  typeof node.url === "string" && typeof node.title === "string"
    ? parseTagTitle(node.title)
    : null;

/** Every tag in a stored editor state, in document order. */
export function collectTags(state: unknown): LinkTag[] {
  if (!isJsonNode(state)) return [];
  const tag = tagOf(state);
  if (tag) return [tag];
  const children = isJsonNode(state.root)
    ? [state.root]
    : Array.isArray(state.children)
      ? state.children
      : [];
  return children.flatMap(collectTags);
}

/**
 * A copy of a stored editor state with each tag's url set by `hrefOf`. Where
 * `hrefOf` returns null the tag is unwrapped, leaving its text in place.
 */
export function mapTags<T>(
  state: T,
  hrefOf: (tag: LinkTag) => string | null,
): T {
  const walk = (node: unknown): unknown[] => {
    if (!isJsonNode(node)) return [node];
    const tag = tagOf(node);
    if (tag) {
      const href = hrefOf(tag);
      if (href !== null) return [{ ...node, url: href }];
      return Array.isArray(node.children) ? node.children : [];
    }
    if (isJsonNode(node.root)) return [{ ...node, root: walk(node.root)[0] }];
    if (Array.isArray(node.children)) {
      return [{ ...node, children: node.children.flatMap(walk) }];
    }
    return [node];
  };
  // The root is never a tag, so it maps to exactly one node of the same shape.
  return walk(state)[0] as T;
}
