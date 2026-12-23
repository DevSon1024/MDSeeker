import { describe, it, expect } from "vitest";
import { parseCsvSafe } from "./csvParser";

describe("parseCsvSafe", () => {
  it("parses standard CSV with CRLF line endings and trailing empty lines", () => {
    const csv = "name,age,city\r\nAlice,30,Seattle\r\nBob,25,Austin\r\n\r\n";
    const result = parseCsvSafe(csv);

    expect(result.warning).toBeNull();
    expect(result.headers).toEqual(["name", "age", "city"]);
    expect(result.columnCount).toBe(3);
    expect(result.rows).toEqual([
      ["Alice", "30", "Seattle"],
      ["Bob", "25", "Austin"],
    ]);
  });

  it("handles quoted fields, embedded commas, escaped quotes, and embedded newlines", () => {
    const csv = [
      'id,description,notes',
      '1,"Hello, ""World""","Line 1\nLine 2"',
      '2,,empty-middle',
    ].join("\n");

    const result = parseCsvSafe(csv);

    expect(result.warning).toBeNull();
    expect(result.headers).toEqual(["id", "description", "notes"]);
    expect(result.rows).toEqual([
      ["1", 'Hello, "World"', "Line 1\nLine 2"],
      ["2", "", "empty-middle"],
    ]);
  });

  it("never throws on unclosed quotes and returns best-effort rows with a warning", () => {
    const csv = 'name,quote\nAlice,"closed"\nBob,"still typing';
    const result = parseCsvSafe(csv);

    expect(result.warning).toContain("Unclosed quote");
    expect(result.headers).toEqual(["name", "quote"]);
    expect(result.rows).toEqual([
      ["Alice", "closed"],
      ["Bob", "still typing"],
    ]);
  });

  it("pads mismatched column counts and emits a non-blocking warning", () => {
    const csv = "a,b,c\n1,2\n3,4,5";
    const result = parseCsvSafe(csv);

    expect(result.warning).toContain("Row 1 has 2 columns");
    expect(result.columnCount).toBe(3);
    expect(result.rows).toEqual([
      ["1", "2", ""],
      ["3", "4", "5"],
    ]);
  });

  it("returns empty structure for empty input", () => {
    const result = parseCsvSafe("   \n  ");
    expect(result).toEqual({
      headers: [],
      rows: [],
      columnCount: 0,
      warning: null,
    });
  });
});
