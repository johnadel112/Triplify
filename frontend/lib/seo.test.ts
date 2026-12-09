import { describe, expect, it } from "vitest";
import { flightSearchMeta, hotelSearchMeta, toSearchParams } from "./seo";

describe("search page metadata", () => {
  it("describes a flight search from the URL", () => {
    expect(flightSearchMeta({ origin: "cai", destination: "fra", date: "2027-06-10" })).toEqual({
      title: "Flights CAI to FRA · 2027-06-10",
      description: "One-way flights from CAI to FRA on 2027-06-10. Compare prices, times and seats left.",
    });
    expect(
      flightSearchMeta({ origin: "CAI", destination: "FRA", date: "2027-06-10", returnDate: "2027-06-17" }).description,
    ).toMatch(/^Round-trip .* returning 2027-06-17/);
  });

  it("falls back to a generic title for missing or malformed criteria", () => {
    expect(flightSearchMeta({}).title).toBe("Search flights");
    expect(flightSearchMeta({ origin: "<script>", destination: "FRA" }).title).toBe("Search flights");
    expect(hotelSearchMeta({}).title).toBe("Search hotels");
  });

  it("describes a hotel search by place and dates", () => {
    const meta = hotelSearchMeta({ city: "  cairo ", country: "egypt", checkInDate: "2027-01-05" });
    expect(meta.title).toBe("Hotels in Cairo, Egypt");
    expect(meta.description).toContain("from 2027-01-05");
    expect(hotelSearchMeta({ city: "x".repeat(200) }).title.length).toBeLessThan(80);
  });

  it("uses the first value of repeated params", () => {
    expect(toSearchParams({ a: ["1", "2"], b: undefined }).toString()).toBe("a=1");
  });
});
