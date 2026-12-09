import { describe, expect, it } from "vitest";
import {
  generateSeatLabels,
  nextFreeRow,
  parseSeatList,
  seatMapProblems,
  seatRows,
} from "./seat-map-editor";

describe("seat map editor helpers", () => {
  it("generates labels row by row up to the capacity", () => {
    expect(generateSeatLabels(3, "acd", 5)).toEqual(["3A", "3C", "3D", "4A", "4C"]);
    expect(generateSeatLabels(1, "", 4)).toEqual([]);
    expect(generateSeatLabels(1, "AA B", 3)).toEqual(["1A", "1B", "2A"]);
  });

  it("parses pasted labels in any separator", () => {
    expect(parseSeatList(" 1a, 1b;\n2c  2D ")).toEqual(["1A", "1B", "2C", "2D"]);
  });

  it("reports the problems the server would reject", () => {
    expect(seatMapProblems(["1A", "1B"], 2)).toEqual([]);
    const problems = seatMapProblems(["01A", "1B", "1B"], 4, { Business: ["1B"] });
    expect(problems).toHaveLength(4);
    expect(problems[0]).toMatch(/01A/);
    expect(problems[1]).toMatch(/Each seat once: 1B/);
    expect(problems[2]).toMatch(/4 seats; the map lists 3/);
    expect(problems[3]).toMatch(/Already used in Business: 1B/);
  });

  it("starts after the rows other cabins use and groups seats by row", () => {
    expect(nextFreeRow({})).toBe(1);
    expect(nextFreeRow({ First: ["1A", "2F"], Business: ["5C"] })).toBe(6);
    expect(seatRows(["10A", "2B", "2A"])).toEqual([
      { row: 2, seats: ["2B", "2A"] },
      { row: 10, seats: ["10A"] },
    ]);
  });
});
