import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, cleanup, within } from "@testing-library/react";
import {
  buildJsonGraphLayout,
  detectColorSwatch,
  parseJsonSafe,
} from "./jsonGraphLayout";
import { JsonGraphVisualizer } from "./JsonGraphVisualizer";
import { JsonWorkspace } from "./JsonWorkspace";
import { LoadedDocument } from "@/types/document";

const sampleJson = JSON.stringify(
  {
    fruits: [
      {
        name: "Apple",
        color: "#FF0000",
        details: { type: "Pome", season: "Fall" },
        nutrients: { calories: 52, fiber: "2.4g" },
      },
      {
        name: "Banana",
        color: "#FFFF00",
        details: { type: "Berry", season: "Year-round" },
      },
    ],
  },
  null,
  2
);

describe("jsonGraphLayout", () => {
  it("parses valid and invalid JSON safely", () => {
    const valid = parseJsonSafe('{"a": 1}');
    expect(valid.ok).toBe(true);

    const invalid = parseJsonSafe("{bad json");
    expect(invalid.ok).toBe(false);
  });

  it("detects valid hex and rgb color literals", () => {
    expect(detectColorSwatch("#FF0000")).toBe("#FF0000");
    expect(detectColorSwatch("#0f8")).toBe("#0f8");
    expect(detectColorSwatch("rgb(255, 0, 128)")).toBe("rgb(255, 0, 128)");
    expect(detectColorSwatch("not-a-color")).toBeUndefined();
  });

  it("builds positioned nodes and labeled edges from nested JSON", () => {
    const parsed = JSON.parse(sampleJson);
    const graph = buildJsonGraphLayout(parsed);

    expect(graph.stats.isValid).toBe(true);
    expect(graph.nodes.length).toBeGreaterThanOrEqual(6);
    expect(graph.edges.length).toBeGreaterThanOrEqual(5);

    const edgeLabels = graph.edges.map((e) => e.label);
    expect(edgeLabels).toContain("fruits");
    expect(edgeLabels).toContain("details");
    expect(edgeLabels).toContain("nutrients");

    // Color swatch should be attached to Apple node
    const appleNode = graph.nodes.find((n) => n.searchText.includes("apple"));
    expect(appleNode).toBeDefined();
    const colorRow = appleNode?.rows.find((r) => r.key === "color");
    expect(colorRow?.colorSwatch).toBe("#FF0000");
  });
});

describe("JsonGraphVisualizer & JsonWorkspace", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    cleanup();
  });

  it("renders nodes, edges, and supports node search", () => {
    const parsed = JSON.parse(sampleJson);
    render(<JsonGraphVisualizer data={parsed} />);

    expect(screen.getByRole("region", { name: "JSON visual graph canvas" })).toBeDefined();
    expect(screen.getByText("Apple")).toBeDefined();
    expect(screen.getByText("Banana")).toBeDefined();

    const searchInput = screen.getByLabelText("Search JSON node");
    fireEvent.change(searchInput, { target: { value: "Banana" } });
    expect(screen.getByText("1/1")).toBeDefined();
  });

  it("renders JsonWorkspace in reading, source, and split modes", () => {
    const doc: LoadedDocument = {
      canonicalPath: "C:\\data\\fruits.json",
      fileName: "fruits.json",
      fileExtension: "json",
      fileSizeBytes: sampleJson.length,
      lastModifiedTimestamp: Date.now(),
      rawContent: sampleJson,
    };

    const { rerender } = render(<JsonWorkspace document={doc} viewMode="reading" />);
    expect(screen.getByRole("region", { name: "JSON visual graph canvas" })).toBeDefined();

    rerender(<JsonWorkspace document={doc} viewMode="source" />);
    expect(screen.getByText("JSON")).toBeDefined();
    expect(screen.getByText("fruits.json")).toBeDefined();

    rerender(<JsonWorkspace document={doc} viewMode="split" />);
    expect(screen.getByRole("separator", { name: "Resize JSON split panels" })).toBeDefined();
    expect(screen.getByRole("region", { name: "JSON tree preview" })).toBeDefined();
  });

  it("keeps last valid preview dimmed with error banner when invalid JSON is typed", () => {
    const validDoc: LoadedDocument = {
      canonicalPath: "C:\\data\\live.json",
      fileName: "live.json",
      fileExtension: "json",
      fileSizeBytes: 20,
      lastModifiedTimestamp: Date.now(),
      rawContent: '{"status":"ok"}',
    };

    const { rerender } = render(<JsonWorkspace document={validDoc} viewMode="split" />);
    expect(screen.getByText("Valid JSON")).toBeDefined();
    const preview = screen.getByRole("region", { name: "JSON tree preview" });
    expect(within(preview).getByText('"ok"')).toBeDefined();

    rerender(
      <JsonWorkspace
        document={{ ...validDoc, rawContent: '{"status":' }}
        viewMode="split"
      />
    );
    expect(screen.getByText("JSON Error")).toBeDefined();
    expect(screen.getByText(/Invalid JSON Syntax/i)).toBeDefined();
    expect(screen.getByText("Showing last valid preview")).toBeDefined();
    expect(within(screen.getByRole("region", { name: "JSON tree preview" })).getByText('"ok"')).toBeDefined();
  });

  it("handles rapid pointer pan and release without null ref errors", () => {
    const parsed = JSON.parse(sampleJson);
    render(<JsonGraphVisualizer data={parsed} />);
    const canvas = screen.getByRole("region", { name: "JSON visual graph canvas" });

    fireEvent.pointerDown(canvas, { button: 0, clientX: 100, clientY: 100, pointerId: 1 });
    fireEvent.pointerMove(canvas, { clientX: 150, clientY: 140, pointerId: 1 });
    fireEvent.pointerUp(canvas, { pointerId: 1 });

    expect(canvas).toBeDefined();
  });

  it("displays syntax error banner for invalid JSON in visual mode", () => {
    const badDoc: LoadedDocument = {
      canonicalPath: "C:\\data\\broken.json",
      fileName: "broken.json",
      fileExtension: "json",
      fileSizeBytes: 12,
      lastModifiedTimestamp: Date.now(),
      rawContent: "{ invalid }",
    };

    render(<JsonWorkspace document={badDoc} viewMode="reading" />);
    expect(screen.getByText(/Invalid JSON Syntax/i)).toBeDefined();
  });
});
