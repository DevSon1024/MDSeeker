import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { useDocumentStore } from "./documentStore";
import * as documentService from "@/services/documentService";
import * as markdownService from "@/services/markdownService";
import { MarkdownDocument } from "@/types/markdown";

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

function makeParsedDoc(title: string): MarkdownDocument {
  return {
    blocks: [
      {
        type: "heading",
        level: 1,
        id: null,
        content: [{ type: "text", value: title }],
      },
    ],
    metadata: {
      title,
      wordCount: 1,
      characterCount: title.length,
      readingTimeMinutes: 0.1,
      frontmatter: null,
      hasTables: false,
      hasCodeBlocks: false,
      hasMath: false,
      hasMermaid: false,
      hasTaskLists: false,
      headingsCount: 1,
    },
    parserVersion: "pulldown-cmark-0.13",
  };
}

describe("documentStore live editing, race guard, and saving", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers();
    useDocumentStore.getState().closeAllDocuments();
  });

  afterEach(() => {
    vi.useRealTimers();
    useDocumentStore.getState().closeAllDocuments();
  });

  it("tracks dirty state when content changes and resets when reverted", async () => {
    vi.mocked(documentService.readMarkdownFile).mockResolvedValueOnce({
      canonicalPath: "C:/docs/edit.md",
      fileName: "edit.md",
      fileExtension: "md",
      fileSizeBytes: 10,
      lastModifiedTimestamp: 1000,
      rawContent: "# Initial",
    });
    vi.mocked(markdownService.parseMarkdown).mockResolvedValueOnce(makeParsedDoc("Initial"));

    await useDocumentStore.getState().loadDocumentByPath("C:/docs/edit.md");
    expect(useDocumentStore.getState().isDirty).toBe(false);

    useDocumentStore.getState().updateDocumentContent("C:/docs/edit.md", "# Modified");
    expect(useDocumentStore.getState().isDirty).toBe(true);
    expect(useDocumentStore.getState().hasDirtyDocuments()).toBe(true);
    expect(useDocumentStore.getState().document?.rawContent).toBe("# Modified");

    // Reverting to savedContent clears dirty state
    useDocumentStore.getState().updateDocumentContent("C:/docs/edit.md", "# Initial");
    expect(useDocumentStore.getState().isDirty).toBe(false);
    expect(useDocumentStore.getState().hasDirtyDocuments()).toBe(false);
  });

  it("debounces live Markdown parsing and ignores stale out-of-order parse results", async () => {
    vi.mocked(documentService.readMarkdownFile).mockResolvedValueOnce({
      canonicalPath: "C:/docs/race.md",
      fileName: "race.md",
      fileExtension: "md",
      fileSizeBytes: 10,
      lastModifiedTimestamp: 1000,
      rawContent: "# Start",
    });
    vi.mocked(markdownService.parseMarkdown).mockResolvedValueOnce(makeParsedDoc("Start"));

    await useDocumentStore.getState().loadDocumentByPath("C:/docs/race.md");

    let resolveFirst!: (doc: MarkdownDocument) => void;
    let resolveSecond!: (doc: MarkdownDocument) => void;

    vi.mocked(markdownService.parseMarkdown)
      .mockImplementationOnce(
        () =>
          new Promise((res) => {
            resolveFirst = res;
          })
      )
      .mockImplementationOnce(
        () =>
          new Promise((res) => {
            resolveSecond = res;
          })
      );

    // Edit 1 + debounce flush
    useDocumentStore.getState().updateDocumentContent("C:/docs/race.md", "# First");
    await vi.advanceTimersByTimeAsync(160);
    expect(markdownService.parseMarkdown).toHaveBeenCalledTimes(2);

    // Edit 2 before Edit 1 resolves
    useDocumentStore.getState().updateDocumentContent("C:/docs/race.md", "# Second");
    await vi.advanceTimersByTimeAsync(160);
    expect(markdownService.parseMarkdown).toHaveBeenCalledTimes(3);

    // Resolve Edit 2 first, then stale Edit 1
    resolveSecond(makeParsedDoc("Second"));
    await Promise.resolve();
    expect(useDocumentStore.getState().parsedDocument?.metadata.title).toBe("Second");

    resolveFirst(makeParsedDoc("First"));
    await Promise.resolve();
    // Must NOT overwrite "Second" with stale "First"
    expect(useDocumentStore.getState().parsedDocument?.metadata.title).toBe("Second");
  });

  it("saves document atomically and clears dirty flag", async () => {
    vi.mocked(documentService.readMarkdownFile).mockResolvedValueOnce({
      canonicalPath: "C:/docs/save.json",
      fileName: "save.json",
      fileExtension: "json",
      fileSizeBytes: 12,
      lastModifiedTimestamp: 1000,
      rawContent: '{"a":1}',
    });

    await useDocumentStore.getState().loadDocumentByPath("C:/docs/save.json");
    // JSON skips Markdown AST parsing
    expect(markdownService.parseMarkdown).not.toHaveBeenCalled();

    useDocumentStore.getState().updateDocumentContent("C:/docs/save.json", '{"a":2}');
    expect(useDocumentStore.getState().isDirty).toBe(true);

    vi.mocked(documentService.saveDocumentToDisk).mockResolvedValueOnce({
      canonical_path: "C:/docs/save.json",
      file_name: "save.json",
      file_extension: "json",
      file_size_bytes: 7,
      last_modified_timestamp: 2000,
      is_readonly: false,
    });

    const ok = await useDocumentStore.getState().saveDocument("C:/docs/save.json");
    expect(ok).toBe(true);
    expect(useDocumentStore.getState().isDirty).toBe(false);
    expect(useDocumentStore.getState().saveError).toBeNull();
  });
});
