import { describe, expect, it } from "vitest";
import { formatAverage, replyProblem, REPLY_MAX } from "./review-replies";

describe("review reply helpers", () => {
  it("requires visible text within the server limit", () => {
    expect(replyProblem("   \n")).toMatch(/Write a reply/);
    expect(replyProblem("Thanks for staying with us")).toBe("");
    expect(replyProblem("x".repeat(REPLY_MAX))).toBe("");
    expect(replyProblem("x".repeat(REPLY_MAX + 1))).toMatch(/2000 characters/);
  });

  it("formats the average rating", () => {
    expect(formatAverage(4.25)).toBe("4.3");
    expect(formatAverage(null)).toBe("–");
  });
});
