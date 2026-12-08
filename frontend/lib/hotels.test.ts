import { afterEach, describe, expect, it, vi } from "vitest";
import {
  DEFAULT_HOTEL_CRITERIA,
  hotelCriteriaToQuery,
  hotelsApi,
  nightsBetween,
  parseHotelCriteria,
  stayEstimate,
  validateHotelCriteria,
  validateRoomChoices,
  type HotelCriteria,
  type PublicRoom,
} from "./hotels";

const criteria = (over: Partial<HotelCriteria> = {}): HotelCriteria => ({
  ...DEFAULT_HOTEL_CRITERIA,
  city: "Cairo",
  checkInDate: "2027-01-10",
  checkOutDate: "2027-01-13",
  ...over,
});
const room = (id: string, maxOccupancy: number, pricePerNight: number): PublicRoom => ({
  id,
  hotelId: "h",
  name: `Room ${id}`,
  number: id,
  type: "Double",
  beds: 1,
  maxOccupancy,
  pricePerNight,
});

afterEach(() => vi.unstubAllGlobals());

describe("hotel search criteria (HTL-11, HTL-12)", () => {
  it("round-trips through the URL and ignores malformed values", () => {
    const c = criteria({ guests: 3, rooms: 2, maxPrice: 200, minRating: 4, sortBy: "rating" });
    expect(parseHotelCriteria(new URLSearchParams(hotelCriteriaToQuery(c)))).toEqual({ ...c, minPrice: undefined });
    expect(
      parseHotelCriteria(new URLSearchParams("checkInDate=10/01&guests=0&rooms=99&minRating=9&sortBy=x")),
    ).toMatchObject({ checkInDate: "", guests: 2, rooms: 1, minRating: undefined, sortBy: "price" });
  });

  it("checks destination, dates, guests per room and price range like the backend", () => {
    expect(validateHotelCriteria(criteria(), "2027-01-01")).toEqual({});
    expect(validateHotelCriteria(criteria({ city: "" }), "2027-01-01").destination).toBeDefined();
    expect(validateHotelCriteria(criteria({ checkInDate: "2026-12-31" }), "2027-01-01").checkInDate).toMatch(/past/);
    expect(validateHotelCriteria(criteria({ checkOutDate: "2027-01-10" }), "2027-01-01").checkOutDate).toMatch(/after/);
    expect(validateHotelCriteria(criteria({ checkOutDate: "2027-02-20" }), "2027-01-01").checkOutDate).toMatch(/30/);
    expect(validateHotelCriteria(criteria({ guests: 1, rooms: 2 }), "2027-01-01").guests).toBeDefined();
    expect(validateHotelCriteria(criteria({ minPrice: 300, maxPrice: 100 }), "2027-01-01").price).toBeDefined();
    expect(nightsBetween("2027-01-10", "2027-01-13")).toBe(3);
  });
});

describe("room choices (HTL-16)", () => {
  const rooms = new Map([room("a", 2, 100.5), room("b", 4, 220)].map((r) => [r.id, r]));

  it("needs an adult per room, children aged 0–17 and no more guests than the room sleeps", () => {
    expect(validateRoomChoices([], rooms).rooms).toBeDefined();
    expect(validateRoomChoices([{ roomId: "a", adults: 2, childrenAges: [] }], rooms)).toEqual({});
    expect(validateRoomChoices([{ roomId: "a", adults: 2, childrenAges: [5] }], rooms).a).toMatch(/at most 2/);
    expect(validateRoomChoices([{ roomId: "b", adults: 1, childrenAges: [18] }], rooms).b).toMatch(/0–17/);
    expect(validateRoomChoices([{ roomId: "b", adults: 0, childrenAges: [3] }], rooms).b).toMatch(/adult/);
    expect(validateRoomChoices([{ roomId: "gone", adults: 1, childrenAges: [] }], rooms).gone).toBeDefined();
  });

  it("estimates the stay in cents to avoid rounding drift", () => {
    expect(
      stayEstimate(
        [
          { roomId: "a", adults: 1, childrenAges: [] },
          { roomId: "b", adults: 2, childrenAges: [4] },
        ],
        rooms,
        3,
      ),
    ).toEqual({ nightly: 320.5, total: 961.5 });
  });
});

describe("hotelsApi", () => {
  it("searches with every filter and reserves with the CSRF header", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ items: [], total: 0, page: 1, pageCount: 0 }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ id: "bk1" }), { status: 201 }));
    vi.stubGlobal("fetch", fetchMock);
    await hotelsApi.search(criteria({ country: "EG", minPrice: 50, maxPrice: 200, minRating: 4, rooms: 2, guests: 3 }));
    const url = String(fetchMock.mock.calls[0][0]);
    for (const part of ["city=Cairo", "country=EG", "minPrice=50", "maxPrice=200", "minRating=4", "rooms=2", "guests=3", "checkInDate=2027-01-10"])
      expect(url).toContain(part);

    await hotelsApi.reserve("h1", "2027-01-10", "2027-01-13", [{ roomId: "a", adults: 2, childrenAges: [6] }]);
    const [path, init] = fetchMock.mock.calls[1] as [string, RequestInit];
    expect(path).toBe("/api/hotel-bookings");
    expect(new Headers(init.headers).get("X-Triplify-CSRF")).toBe("1");
    expect(JSON.parse(String(init.body))).toEqual({
      hotelId: "h1",
      checkInDate: "2027-01-10",
      checkOutDate: "2027-01-13",
      rooms: [{ roomId: "a", adults: 2, childrenAges: [6] }],
    });
  });
});
