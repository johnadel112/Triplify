import { describe, expect, it } from "vitest";
import type { Itinerary } from "./itineraries";
import { linkableItineraries } from "./blog-itinerary";

const it_ = (title: string, isPublic: boolean, hidden = false) =>
  ({ _id: title, title, isPublic, hidden }) as unknown as Itinerary;

describe("blog itinerary helpers", () => {
  it("offers only public, visible itineraries in title order", () => {
    const result = linkableItineraries([
      it_("Zanzibar", true),
      it_("Private", false),
      it_("Hidden", true, true),
      it_("Athens", true),
    ]);
    expect(result.map((i) => i.title)).toEqual(["Athens", "Zanzibar"]);
  });
});
