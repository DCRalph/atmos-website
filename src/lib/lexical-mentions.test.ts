import { describe, expect, test } from "bun:test";
import { collectMentions, mapMentions } from "./lexical-mentions";
import { lexicalToPlainText } from "./gig-import/lexical";

const mention = (kind: string, id: string, label: string) => ({
  type: "mention",
  version: 1,
  kind,
  id,
  label,
  href: null,
});

const state = {
  root: {
    type: "root",
    children: [
      {
        type: "paragraph",
        children: [
          { type: "text", text: "With " },
          mention("artist", "a1", "Old Name"),
          { type: "text", text: " at " },
          mention("venue", "v1", "Valhalla"),
        ],
      },
      { type: "paragraph", children: [mention("bogus", "x", "Nope")] },
    ],
  },
};

describe("mentions", () => {
  test("collects valid mentions in order", () => {
    expect(collectMentions(state).map((m) => m.id)).toEqual(["a1", "v1"]);
  });

  test("maps mentions without touching the rest", () => {
    const mapped = mapMentions(state, (m) => ({
      ...m,
      label: m.label.toUpperCase(),
      href: `/${m.id}`,
    }));
    expect(lexicalToPlainText(mapped)).toBe(
      "With OLD NAME at VALHALLA\n\nNope",
    );
    expect(collectMentions(mapped).map((m) => m.href)).toEqual(["/a1", "/v1"]);
    expect(collectMentions(state)[0]?.label).toBe("Old Name");
  });
});
