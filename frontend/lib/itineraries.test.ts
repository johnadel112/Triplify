import { describe, expect, it } from "vitest";
import { MAX_ITINERARY_DAYS, daysRemaining } from "./itineraries";

describe("ITN-05 day cap", () => {
  it("caps an itinerary at 60 days", () => {
    expect(MAX_ITINERARY_DAYS).toBe(60);
  });

  it("counts the days that still fit and never goes below zero", () => {
    expect(daysRemaining(0)).toBe(60);
    expect(daysRemaining(59)).toBe(1);
    expect(daysRemaining(60)).toBe(0);
    expect(daysRemaining(75)).toBe(0);
  });
});
