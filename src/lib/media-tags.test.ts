import { describe, test } from "bun:test";
import assert from "node:assert/strict";

import { taggedPeople } from "./media-tags";

describe("taggedPeople", () => {
  test("lists artists before names, linking only published profiles", () => {
    const profile = (handle: string, isPublished: boolean) => ({
      artistProfile: {
        id: handle,
        handle,
        displayName: handle.toUpperCase(),
        isPublished,
        avatarFileId: null,
      },
    });
    const people = taggedPeople({
      artists: [profile("nova", true), profile("draft", false)],
      people: [{ name: "Jess" }],
    });
    assert.deepEqual(
      people.map(({ name, href }) => [name, href]),
      [
        ["NOVA", "/@nova"],
        ["DRAFT", null],
        ["Jess", null],
      ],
    );
  });
});
