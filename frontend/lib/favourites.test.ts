import { describe, expect, it, vi } from "vitest";
import { favouriteHref, findFavourite, matchFavourite, type Favourite, type FavouritesPage } from "./favourites";

const fav = (id: string, type: Favourite["type"], targetId: string | null): Favourite => ({
  id,
  type,
  target: targetId ? { id: targetId, title: targetId } : null,
});

describe("favourites helpers", () => {
  it("links each type to its public page", () => {
    expect(favouriteHref("HOTEL", "a")).toBe("/hotels/a");
    expect(favouriteHref("FLIGHT", "b")).toBe("/flights/b");
    expect(favouriteHref("ITINERARY", "c")).toBe("/itineraries/c");
    expect(favouriteHref("BLOG_POST", "d")).toBe("/blog/d");
  });

  it("matches by type and target, ignoring unavailable items", () => {
    const items = [fav("1", "HOTEL", null), fav("2", "FLIGHT", "x"), fav("3", "HOTEL", "x")];
    expect(matchFavourite(items, "HOTEL", "x")?.id).toBe("3");
    expect(matchFavourite(items, "BLOG_POST", "x")).toBeNull();
  });

  it("pages until it finds the favourite or runs out", async () => {
    const pages: FavouritesPage[] = [
      { items: [fav("1", "HOTEL", "a")], total: 3, page: 1, pageCount: 3 },
      { items: [fav("2", "HOTEL", "b")], total: 3, page: 2, pageCount: 3 },
      { items: [fav("3", "FLIGHT", "c")], total: 3, page: 3, pageCount: 3 },
    ];
    const list = vi.fn(async (page: number) => pages[page - 1]);
    expect((await findFavourite("HOTEL", "b", list))?.id).toBe("2");
    expect(list).toHaveBeenCalledTimes(2);
    list.mockClear();
    expect(await findFavourite("HOTEL", "zzz", list)).toBeNull();
    expect(list).toHaveBeenCalledTimes(3);
  });

  it("stops on an empty list", async () => {
    const list = vi.fn(async () => ({ items: [], total: 0, page: 1, pageCount: 0 }));
    expect(await findFavourite("HOTEL", "a", list)).toBeNull();
    expect(list).toHaveBeenCalledTimes(1);
  });
});
