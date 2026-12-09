import { describe, expect, it } from "vitest";
import { budgetParts, cityLabel, formatMoney, formatShare, transportLabel } from "./budget-summary";
import type { BudgetSummaryResponse } from "./itineraries";

const summary: BudgetSummaryResponse = {
  itineraryId: "i1",
  targetCurrency: "GBP",
  categorySubtotals: { food: 50, accommodation: 300, inCityTransport: 0, activities: 50 },
  intercityTransportTotal: 100,
  transportCosts: [],
  days: [],
  overallTotal: 500,
};

describe("budgetParts", () => {
  it("lists every part with its share of the total, largest first, counting intercity transport", () => {
    const parts = budgetParts(summary);
    expect(parts.map((p) => p.key)).toEqual(["accommodation", "intercity", "food", "activities", "inCityTransport"]);
    expect(parts[0]).toMatchObject({ label: "Accommodation", amount: 300, share: 0.6 });
    expect(parts.find((p) => p.key === "intercity")?.share).toBe(0.2);
    expect(parts.reduce((s, p) => s + p.share, 0)).toBeCloseTo(1);
  });

  it("gives zero shares for an empty budget instead of dividing by zero", () => {
    const empty = { ...summary, categorySubtotals: { food: 0, accommodation: 0, inCityTransport: 0, activities: 0 }, intercityTransportTotal: 0, overallTotal: 0 };
    expect(budgetParts(empty).every((p) => p.share === 0)).toBe(true);
  });
});

describe("formatting", () => {
  it("formats money with the currency symbol, and survives unknown codes", () => {
    expect(formatMoney(1234.5, "GBP")).toBe("£1,234.50");
    expect(formatMoney(166.99, "USD")).toBe("$166.99");
    expect(formatMoney(10, "XYZ")).toMatch(/10\.00/);
  });

  it("shows shares as whole percentages, with slivers as <1%", () => {
    expect(formatShare(0.6)).toBe("60%");
    expect(formatShare(0.004)).toBe("<1%");
    expect(formatShare(0)).toBe("0%");
  });

  it("turns stored codes into labels", () => {
    expect(cityLabel("new_york")).toBe("New York");
    expect(cityLabel("paris")).toBe("Paris");
    expect(transportLabel("FLIGHT")).toBe("Flight");
  });
});
