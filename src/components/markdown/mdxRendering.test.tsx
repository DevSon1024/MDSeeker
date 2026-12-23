import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, cleanup } from "@testing-library/react";
import { MarkdownContent } from "./MarkdownContent";
import { MarkdownDocument } from "@/types/markdown";
import { useDocumentStore } from "@/stores/documentStore";
import * as documentService from "@/services/documentService";
import * as markdownService from "@/services/markdownService";

vi.mock("@/services/documentService", () => ({
  openMarkdownFileDialog: vi.fn(),
  readMarkdownFile: vi.fn(),
  saveDocumentToDisk: vi.fn(),
  saveDocumentAsToDisk: vi.fn(),
  validateMarkdownFile: vi.fn(),
  getFileMetadata: vi.fn(),
  revealInFileExplorer: vi.fn(),
}));

vi.mock("@/services/markdownService", () => ({
  parseMarkdown: vi.fn(),
}));

describe("MDX rendering & live editing", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useDocumentStore.getState().closeAllDocuments();
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    useDocumentStore.getState().closeAllDocuments();
  });

  it("renders frontmatter, collapsible ESM imports, and JSX component cards safely", () => {
    const mdxDoc: MarkdownDocument = {
      blocks: [
        {
          type: "mdxEsm",
          code: "import { Callout } from './Callout'",
        },
        {
          type: "mdxJsxElement",
          name: "Callout",
          attributes: [{ name: "type", value: "info" }],
          isSelfClosing: false,
          children: [
            {
              type: "paragraph",
              content: [{ type: "text", value: "Inside Callout body" }],
            },
          ],
        },
        {
          type: "htmlBlock",
          content: "<script>alert('xss')</script><p>Safe HTML</p>",
        },
      ],
      metadata: {
        title: "MDX Demo",
        wordCount: 5,
        characterCount: 30,
        readingTimeMinutes: 0.1,
        frontmatter: "title: MDX Demo\nauthor: Devson",
        hasTables: false,
        hasCodeBlocks: false,
        hasMath: false,
        hasMermaid: false,
        hasTaskLists: false,
        headingsCount: 0,
      },
      parserVersion: "pulldown-cmark-0.13+mdx",
    };

    const { container } = render(<MarkdownContent document={mdxDoc} />);

    // Frontmatter toggle
    const fmToggle = screen.getByText("Document Metadata (Frontmatter)");
    fireEvent.click(fmToggle);
    expect(screen.getByText(/author: Devson/)).toBeDefined();

    // ESM block is collapsed by default, expands on click
    expect(screen.getByText("MDX Import")).toBeDefined();

    // JSX Component card + children rendered
    expect(screen.getByText("<Callout>")).toBeDefined();
    expect(screen.getByText('"info"')).toBeDefined();
    expect(screen.getByText("Inside Callout body")).toBeDefined();

    // Sanitizer still strips script tags
    expect(container.querySelector("script")).toBeNull();
    expect(screen.getByText("Safe HTML")).toBeDefined();
  });

  it("parses .mdx files with { mdx: true } on load and live edit", async () => {
    vi.useFakeTimers();

    vi.mocked(documentService.readMarkdownFile).mockResolvedValueOnce({
      canonicalPath: "C:/docs/guide.mdx",
      fileName: "guide.mdx",
      fileExtension: "mdx",
      fileSizeBytes: 32,
      lastModifiedTimestamp: 1000,
      rawContent: "# MDX Guide",
    });

    const parsedStub: MarkdownDocument = {
      blocks: [],
      metadata: {
        title: "MDX Guide",
        wordCount: 2,
        characterCount: 11,
        readingTimeMinutes: 0.1,
        frontmatter: null,
        hasTables: false,
        hasCodeBlocks: false,
        hasMath: false,
        hasMermaid: false,
        hasTaskLists: false,
        headingsCount: 1,
      },
      parserVersion: "pulldown-cmark-0.13+mdx",
    };
    vi.mocked(markdownService.parseMarkdown).mockResolvedValue(parsedStub);

    await useDocumentStore.getState().loadDocumentByPath("C:/docs/guide.mdx");
    expect(markdownService.parseMarkdown).toHaveBeenCalledWith("# MDX Guide", { mdx: true });

    useDocumentStore.getState().updateDocumentContent("C:/docs/guide.mdx", "<Badge />");
    expect(useDocumentStore.getState().isDirty).toBe(true);

    await vi.advanceTimersByTimeAsync(160);
    expect(markdownService.parseMarkdown).toHaveBeenLastCalledWith("<Badge />", { mdx: true });
  });
});
