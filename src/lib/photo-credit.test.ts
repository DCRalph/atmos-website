import { describe, test } from "bun:test";
import assert from "node:assert/strict";

import { photoCreditSchema } from "./photo-credit";

const parse = (name: string, url: string) =>
  photoCreditSchema.safeParse({ name, url });

describe("photoCreditSchema", () => {
  test("a blank name clears the credit, link included", () => {
    assert.deepEqual(parse("  ", "sam.photo").data, {
      creditName: null,
      creditUrl: null,
    });
  });

  test("a name without a link is fine", () => {
    assert.deepEqual(parse("Sam", " ").data, {
      creditName: "Sam",
      creditUrl: null,
    });
  });

  test("turns an @handle into its Instagram profile", () => {
    assert.deepEqual(parse(" Sam Rivera ", "@sam.rivera_").data, {
      creditName: "Sam Rivera",
      creditUrl: "https://www.instagram.com/sam.rivera_/",
    });
  });

  test("adds https to a bare domain and keeps full URLs", () => {
    assert.equal(
      parse("Sam", "instagram.com/sam").data?.creditUrl,
      "https://instagram.com/sam",
    );
    assert.equal(
      parse("Sam", "http://sam.photo/gigs").data?.creditUrl,
      "http://sam.photo/gigs",
    );
  });

  test("rejects a link that is not one", () => {
    assert.equal(parse("Sam", "sam rivera").success, false);
    assert.equal(parse("Sam", "javascript:alert(1)").success, false);
  });
});
