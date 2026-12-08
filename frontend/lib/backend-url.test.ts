import { describe, expect, it } from "vitest";
import { backendUrl } from "./backend-url";

describe("backendUrl", () => {
  it("defaults to the local backend", () => {
    expect(backendUrl(undefined)).toBe("http://localhost:3000");
    expect(backendUrl("  ")).toBe("http://localhost:3000");
  });
  it("adds https:// to a bare host", () => {
    expect(backendUrl("triplify.up.railway.app")).toBe("https://triplify.up.railway.app");
  });
  it("keeps an explicit scheme and drops a trailing slash or /api", () => {
    expect(backendUrl("http://localhost:3000/")).toBe("http://localhost:3000");
    expect(backendUrl("https://triplify.up.railway.app/api/")).toBe("https://triplify.up.railway.app");
  });
});
