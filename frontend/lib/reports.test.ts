import { describe, expect, it } from "vitest";
import { checkReportReason, REPORT_LABELS } from "./reports";

describe("community reports", () => {
  it("labels every target the backend accepts", () => {
    expect(REPORT_LABELS).toEqual({ POST: "post", COMMENT: "comment", REVIEW: "review", ITINERARY: "itinerary" });
  });

  it("trims the reason and requires 3 to 1,000 characters", () => {
    expect(checkReportReason("  spam link  ")).toEqual({ value: "spam link" });
    expect(checkReportReason(" ab ")).toHaveProperty("error");
    expect(checkReportReason("x".repeat(1001))).toHaveProperty("error");
    expect(checkReportReason("x".repeat(1000))).toEqual({ value: "x".repeat(1000) });
  });
});
