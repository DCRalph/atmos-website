import { describe, expect, test } from "bun:test";
import { collectTags, mapTags, parseTagTitle } from "./link-tags";
import { lexicalToPlainText } from "./gig-import/lexical";

const link = (title: string | null, text: string) => ({
  type: "social-pill-link",
  version: 1,
  url: "https://old.example",
  title,
  children: [{ type: "text", text }],
});

const state = {
  root: {
    type: "root",
    children: [
      {
        type: "paragraph",
        children: [
          { type: "text", text: "With " },
          link("tag:artist:a1", "Kid"),
          { type: "text", text: " and " },
          link("tag:artist:gone", "Ghost"),
          { type: "text", text: " at " },
          link("tag:venue:v1", "Valhalla"),
          { type: "text", text: ". " },
          link(null, "Tickets"),
        ],
      },
    ],
  },
};

describe("link tags", () => {
  test("parses only well-formed tag titles", () => {
    expect(parseTagTitle("tag:venue:v1")).toEqual({ kind: "venue", id: "v1" });
    expect(parseTagTitle("tag:bogus:x")).toBe(null);
    expect(parseTagTitle("instagram-pill")).toBe(null);
    expect(parseTagTitle(null)).toBe(null);
  });

  test("collects tags but not ordinary links", () => {
    expect(collectTags(state).map((t) => t.id)).toEqual(["a1", "gone", "v1"]);
  });

  test("sets tag urls and unwraps the unresolved ones", () => {
    const hrefs: Record<string, string> = { a1: "/@kid", v1: "https://maps" };
    const mapped = mapTags(state, (tag) => hrefs[tag.id] ?? null);

    expect(lexicalToPlainText(mapped)).toBe(
      "With Kid and Ghost at Valhalla. Tickets",
    );
    const urls = mapped.root.children[0]!.children.flatMap((node) =>
      "url" in node ? [node.url] : [],
    );
    expect(urls).toEqual(["/@kid", "https://maps", "https://old.example"]);
    expect(collectTags(mapped).map((t) => t.id)).toEqual(["a1", "v1"]);
  });
});
