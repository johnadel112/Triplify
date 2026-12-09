import { describe, expect, it } from "vitest";
import { formatShare, humanize, revenueByCurrency, sumCounts, toBars } from "./analytics";

describe("analytics helpers", () => {
  it("keeps the given order, shows zero rows and appends unknown keys", () => {
    const bars = toBars(
      [
        { _id: "CONFIRMED", count: 6 },
        { _id: "WEIRD", count: 2 },
        { _id: "PENDING", count: 2 },
      ],
      ["PENDING", "CONFIRMED", "CANCELLED"],
    );
    expect(bars.map((b) => [b.key, b.count])).toEqual([
      ["PENDING", 2],
      ["CONFIRMED", 6],
      ["CANCELLED", 0],
      ["WEIRD", 2],
    ]);
    expect(bars[1].scale).toBe(1);
    expect(bars[0].scale).toBeCloseTo(1 / 3);
    expect(bars[1].share).toBeCloseTo(0.6);
    expect(bars[3].label).toBe("Weird");
  });

  it("handles an empty dataset without dividing by zero", () => {
    expect(toBars([], ["A"])).toEqual([{ key: "A", label: "A", count: 0, scale: 0, share: 0 }]);
  });

  it("formats labels and shares", () => {
    expect(humanize("PENDING_PAYMENT")).toBe("Pending payment");
    expect(humanize(null)).toBe("Unknown");
    expect(formatShare(0.004)).toBe("<1%");
    expect(formatShare(0.456)).toBe("46%");
    expect(sumCounts([{ _id: "a", count: 2 }, { _id: "b", count: 3 }])).toBe(5);
  });

  it("keeps one revenue row per currency, never summed", () => {
    const rows = revenueByCurrency([
      { currency: "USD", paid: 10, refunded: 0, net: 10 },
      { currency: "EGP", paid: 500, refunded: 50, net: 450 },
    ]);
    expect(rows.map((r) => r.currency)).toEqual(["EGP", "USD"]);
    expect(rows).toHaveLength(2);
  });
});
