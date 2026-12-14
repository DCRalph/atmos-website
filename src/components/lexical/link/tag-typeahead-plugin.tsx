"use client";

import { useCallback, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { keepPreviousData } from "@tanstack/react-query";
import { useLexicalComposerContext } from "@lexical/react/LexicalComposerContext";
import {
  LexicalTypeaheadMenuPlugin,
  MenuOption,
  useBasicTypeaheadTriggerMatch,
} from "@lexical/react/LexicalTypeaheadMenuPlugin";
import { $createLinkNode } from "@lexical/link";
import { $createTextNode, type TextNode } from "lexical";
import {
  TAG_KIND_LABEL,
  tagHref,
  tagTitle,
  type TagKind,
} from "~/lib/link-tags";
import { api } from "~/trpc/react";

const PER_KIND = 5;

class TagOption extends MenuOption {
  constructor(
    readonly kind: TagKind,
    readonly id: string,
    readonly label: string,
    readonly description: string | undefined,
  ) {
    super(`${kind}:${id}`);
  }
}

/**
 * Type `@` to tag an artist profile or a venue: a shortcut that inserts the
 * same tag link the link dialog makes. See `~/lib/link-tags`.
 */
export function TagTypeaheadPlugin() {
  const [editor] = useLexicalComposerContext();
  const [query, setQuery] = useState<string | null>(null);
  const triggerFn = useBasicTypeaheadTriggerMatch("@", {
    minLength: 0,
    maxLength: 40,
    allowWhitespace: true,
  });

  const search = { query: query ?? "", limit: PER_KIND };
  const queryOptions = {
    enabled: query !== null,
    placeholderData: keepPreviousData,
  };
  const artists = api.pickers.artistProfiles.useQuery(search, queryOptions);
  const venues = api.pickers.venues.useQuery(search, queryOptions);

  const options = useMemo(
    () => [
      ...(artists.data?.options ?? []).map(
        (o) => new TagOption("artist", o.value, o.label, o.description),
      ),
      ...(venues.data?.options ?? []).map(
        (o) => new TagOption("venue", o.value, o.label, o.description),
      ),
    ],
    [artists.data, venues.data],
  );

  const onSelectOption = useCallback(
    (
      option: TagOption,
      nodeToReplace: TextNode | null,
      closeMenu: () => void,
    ) => {
      editor.update(() => {
        const link = $createLinkNode(tagHref(option.kind, option), {
          title: tagTitle(option),
        });
        link.append($createTextNode(option.label));
        if (nodeToReplace) nodeToReplace.replace(link);
        const space = $createTextNode(" ");
        link.insertAfter(space);
        space.select(1, 1);
        closeMenu();
      });
    },
    [editor],
  );

  return (
    <LexicalTypeaheadMenuPlugin<TagOption>
      onQueryChange={setQuery}
      onSelectOption={onSelectOption}
      triggerFn={triggerFn}
      options={options}
      anchorClassName="z-50"
      menuRenderFn={(
        anchorElementRef,
        { selectedIndex, selectOptionAndCleanUp, setHighlightedIndex },
      ) =>
        anchorElementRef.current && options.length > 0
          ? createPortal(
              <ul
                role="listbox"
                aria-label="Tag an artist or venue"
                className="bg-popover bg-sheen shadow-float text-popover-foreground w-72 rounded-xl border p-1"
              >
                {options.map((option, i) => (
                  <li
                    key={option.key}
                    ref={(el) => option.setRefElement(el)}
                    role="option"
                    aria-selected={selectedIndex === i}
                    data-selected={selectedIndex === i}
                    onMouseEnter={() => setHighlightedIndex(i)}
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => selectOptionAndCleanUp(option)}
                    className="data-[selected=true]:glass-hover flex cursor-default items-center gap-2 rounded-sm px-2 py-1.5 text-sm"
                  >
                    <span className="min-w-0 flex-1">
                      <span className="block truncate">{option.label}</span>
                      {option.description ? (
                        <span className="text-muted-foreground block truncate text-xs">
                          {option.description}
                        </span>
                      ) : null}
                    </span>
                    <span className="text-muted-foreground shrink-0 text-xs">
                      {TAG_KIND_LABEL[option.kind]}
                    </span>
                  </li>
                ))}
              </ul>,
              anchorElementRef.current,
            )
          : null
      }
    />
  );
}
