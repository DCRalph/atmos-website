"use client";

import type { JSX } from "react";
import { useLexicalEditable } from "@lexical/react/useLexicalEditable";
import {
  $applyNodeReplacement,
  DecoratorNode,
  type LexicalNode,
  type NodeKey,
} from "lexical";
import type { Mention, SerializedMentionNode } from "~/lib/lexical-mentions";

/**
 * An artist or venue tag, inserted by `MentionPlugin`. One atomic inline token:
 * backspace removes it whole. See `~/lib/lexical-mentions` for how it is stored
 * and how its link is resolved.
 */
export class MentionNode extends DecoratorNode<JSX.Element> {
  __mention: Mention;

  static override getType(): string {
    return "mention";
  }

  static override clone(node: MentionNode): MentionNode {
    return new MentionNode(node.__mention, node.__key);
  }

  constructor(mention: Mention, key?: NodeKey) {
    super(key);
    this.__mention = mention;
  }

  static override importJSON({
    kind,
    id,
    label,
    href,
  }: SerializedMentionNode): MentionNode {
    return $createMentionNode({ kind, id, label, href: href ?? null });
  }

  override exportJSON(): SerializedMentionNode {
    return { ...super.exportJSON(), type: "mention", ...this.__mention };
  }

  override createDOM(): HTMLElement {
    return document.createElement("span");
  }

  override updateDOM(): false {
    return false;
  }

  override isInline(): true {
    return true;
  }

  override getTextContent(): string {
    return this.__mention.label;
  }

  override decorate(): JSX.Element {
    return <MentionView mention={this.__mention} />;
  }
}

/** A chip while editing; a link (or plain name) when read. */
function MentionView({ mention }: { mention: Mention }) {
  const editable = useLexicalEditable();
  if (editable) {
    return (
      <span className="bg-muted text-foreground rounded-sm px-1 font-medium">
        {mention.label}
      </span>
    );
  }
  if (!mention.href) return <span>{mention.label}</span>;
  const external = mention.href.startsWith("http");
  return (
    <a
      href={mention.href}
      {...(external ? { target: "_blank", rel: "noopener noreferrer" } : {})}
    >
      {mention.label}
    </a>
  );
}

export function $createMentionNode(mention: Mention): MentionNode {
  return $applyNodeReplacement(new MentionNode(mention));
}

export function $isMentionNode(
  node: LexicalNode | null | undefined,
): node is MentionNode {
  return node instanceof MentionNode;
}
