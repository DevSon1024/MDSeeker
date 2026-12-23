import { describe, it, expect, afterEach } from "vitest";
import { render, screen, fireEvent, cleanup } from "@testing-library/react";
import { CsvPreview } from "./CsvPreview";

describe("CsvPreview", () => {
  afterEach(() => {
    cleanup();
  });

  const sampleCsv = [
    "Name,Score,Note",
    'Alice,10,"First, entry"',
    'Charlie,30,"Third ""quoted"" entry"',
    "Bob,20,Second entry",
  ].join("\n");

  it("renders row x column count, headers, and parsed cells", () => {
    render(<CsvPreview rawContent={sampleCsv} />);

    expect(screen.getByText("3 rows × 3 cols")).toBeDefined();
    expect(screen.getByText("Name")).toBeDefined();
    expect(screen.getByText("Score")).toBeDefined();
    expect(screen.getByText("First, entry")).toBeDefined();
    expect(screen.getByText('Third "quoted" entry')).toBeDefined();
  });

  it("filters rows using the search input", () => {
    render(<CsvPreview rawContent={sampleCsv} />);

    const filterInput = screen.getByLabelText("Filter rows");
    fireEvent.change(filterInput, { target: { value: "bob" } });

    expect(screen.getByText("Bob")).toBeDefined();
    expect(screen.queryByText("Alice")).toBeNull();
    expect(screen.queryByText("Charlie")).toBeNull();

    fireEvent.click(screen.getByLabelText("Clear row filter"));
    expect(screen.getByText("Alice")).toBeDefined();
  });

  it("sorts columns ascending, descending, then unsorted on header clicks", () => {
    const { container } = render(<CsvPreview rawContent={sampleCsv} />);

    const getFirstColumnNames = () =>
      Array.from(container.querySelectorAll("tbody tr td:nth-child(2)")).map(
        (td) => td.textContent
      );

    expect(getFirstColumnNames()).toEqual(["Alice", "Charlie", "Bob"]);

    const scoreBtn = screen.getByRole("button", { name: /Score/i });
    fireEvent.click(scoreBtn); // asc
    expect(getFirstColumnNames()).toEqual(["Alice", "Bob", "Charlie"]);

    fireEvent.click(scoreBtn); // desc
    expect(getFirstColumnNames()).toEqual(["Charlie", "Bob", "Alice"]);

    fireEvent.click(scoreBtn); // unsorted
    expect(getFirstColumnNames()).toEqual(["Alice", "Charlie", "Bob"]);
  });

  it("renders a non-blocking warning banner and keeps table visible on unclosed quotes", () => {
    const brokenCsv = 'Name,Role\nAlice,Admin\nBob,"Editing';
    render(<CsvPreview rawContent={brokenCsv} />);

    expect(screen.getByRole("alert").textContent).toContain("Unclosed quote");
    expect(screen.getByText("Alice")).toBeDefined();
    expect(screen.getByText("Editing")).toBeDefined();
  });
});
