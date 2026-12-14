import type { SerializedLexicalNode, Spread } from "lexical";

/**
 * Tags in a rich text description: `@` in the editor picks an artist profile
 * or a venue, and the description stores a `mention` node pointing at it.
 *
 * The node stores the id and the name as it was when tagged. `href` is filled
 * in at read time by `resolveMentions` in `~/server/mentions.ts`, which also
 * refreshes the name, so a renamed artist or an unpublished profile is
 * always shown as it is now.
 */

export const MENTION_KINDS = ["artist", "venue"] as const;
export type MentionKind = (typeof MENTION_KINDS)[number];

export type Mention = {
  kind: MentionKind;
  id: string;
  label: string;
  /** Where the tag links. Null when it has nowhere to go, or is unresolved. */
  href: string | null;
};

export type SerializedMentionNode = Spread<
  Mention & { type: "mention" },
  SerializedLexicalNode
>;

type JsonNode = Record<string, unknown>;

const isJsonNode = (value: unknown): value is JsonNode =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const isMentionKind = (value: unknown): value is MentionKind =>
  MENTION_KINDS.some((kind) => kind === value);

export function isSerializedMention(
  value: unknown,
): value is SerializedMentionNode {
  return (
    isJsonNode(value) &&
    value.type === "mention" &&
    isMentionKind(value.kind) &&
    typeof value.id === "string" &&
    typeof value.label === "string"
  );
}

/** Every mention in a stored editor state, in document order. */
export function collectMentions(state: unknown): SerializedMentionNode[] {
  if (isSerializedMention(state)) return [state];
  if (!isJsonNode(state)) return [];
  const children = isJsonNode(state.root)
    ? [state.root]
    : Array.isArray(state.children)
      ? state.children
      : [];
  return children.flatMap(collectMentions);
}

/** A copy of a stored editor state with every mention passed through `fn`. */
export function mapMentions<T>(
  state: T,
  fn: (mention: SerializedMentionNode) => SerializedMentionNode,
): T {
  const walk = (node: unknown): unknown => {
    if (isSerializedMention(node)) return fn(node);
    if (!isJsonNode(node)) return node;
    if (isJsonNode(node.root)) return { ...node, root: walk(node.root) };
    if (Array.isArray(node.children)) {
      return { ...node, children: node.children.map(walk) };
    }
    return node;
  };
  // `walk` only swaps mention nodes for mention nodes, so the shape holds.
  return walk(state) as T;
}
