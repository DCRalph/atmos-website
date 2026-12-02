import { describe, expect, test } from "bun:test";

import {
  doorAdjustmentLabel,
  doorDiscountCents,
  doorSaleTotalCents,
} from "./door-discount";

describe("doorDiscountCents", () => {
  test("percent rounds to the cent", () => {
    expect(
      doorDiscountCents(6000, { kind: "percent", basisPoints: 1000 }),
    ).toBe(600);
    expect(
      doorDiscountCents(3333, { kind: "percent", basisPoints: 1500 }),
    ).toBe(500);
  });

  test("a fixed amount never takes off more than the sale", () => {
    expect(doorDiscountCents(6000, { kind: "amount", cents: 500 })).toBe(500);
    expect(doorDiscountCents(300, { kind: "amount", cents: 500 })).toBe(300);
  });

  test("a set price is the difference, and never a surcharge", () => {
    expect(doorDiscountCents(6000, { kind: "price", cents: 1500 })).toBe(4500);
    expect(doorDiscountCents(6000, { kind: "price", cents: 0 })).toBe(6000);
    expect(doorDiscountCents(3000, { kind: "price", cents: 4000 })).toBe(0);
  });
});

describe("doorSaleTotalCents", () => {
  test("a custom amount is the total, above the tier price too", () => {
    expect(doorSaleTotalCents(3000, { kind: "custom", cents: 5000 })).toBe(
      5000,
    );
    expect(doorSaleTotalCents(3000, { kind: "custom", cents: 1000 })).toBe(
      1000,
    );
    expect(doorDiscountCents(3000, { kind: "custom", cents: 5000 })).toBe(0);
  });

  test("a discount comes off the subtotal", () => {
    expect(
      doorSaleTotalCents(6000, { kind: "percent", basisPoints: 1000 }),
    ).toBe(5400);
    expect(doorSaleTotalCents(6000, null)).toBe(6000);
  });
});

describe("doorAdjustmentLabel", () => {
  test("reads the way the door says it", () => {
    expect(doorAdjustmentLabel({ kind: "percent", basisPoints: 1000 })).toBe(
      "10% off",
    );
    expect(doorAdjustmentLabel({ kind: "amount", cents: 550 })).toBe(
      "$5.50 off",
    );
    expect(doorAdjustmentLabel({ kind: "price", cents: 1500 })).toBe(
      "Set to $15",
    );
    expect(doorAdjustmentLabel({ kind: "price", cents: 0 })).toBe("Free");
  });
});
