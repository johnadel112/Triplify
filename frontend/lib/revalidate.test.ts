import { afterEach, describe, expect, it, vi } from "vitest";
import { isPublicPageRefresh, refreshForReportTarget, thenRefresh } from "./revalidate";

const ID = "65f0a1b2c3d4e5f6a7b8c9d0";

describe("on-demand ISR refresh", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("accepts only known kinds with an ObjectId", () => {
    expect(isPublicPageRefresh({ kind: "blog", id: ID })).toBe(true);
    expect(isPublicPageRefresh({ kind: "itinerary", id: ID })).toBe(true);
    expect(isPublicPageRefresh({ kind: "hotel", id: ID })).toBe(true);
    expect(isPublicPageRefresh({ kind: "flight", id: ID })).toBe(false);
    expect(isPublicPageRefresh({ kind: "blog", id: "../admin" })).toBe(false);
    expect(isPublicPageRefresh(null)).toBe(false);
  });

  it("maps report targets to the page that shows them", () => {
    expect(refreshForReportTarget("POST", ID)).toEqual({ kind: "blog", id: ID });
    expect(refreshForReportTarget("ITINERARY", ID)).toEqual({ kind: "itinerary", id: ID });
    expect(refreshForReportTarget("REVIEW", ID)).toBeNull();
  });

  it("refreshes only after the change succeeds", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(null, { status: 204 }));
    vi.stubGlobal("window", {});
    vi.stubGlobal("fetch", fetchMock);
    await expect(thenRefresh(Promise.resolve("ok"), "blog", ID)).resolves.toBe("ok");
    expect(fetchMock).toHaveBeenCalledWith("/revalidate", expect.objectContaining({ method: "POST" }));
    fetchMock.mockClear();
    await expect(thenRefresh(Promise.reject(new Error("no")), "blog", ID)).rejects.toThrow("no");
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
