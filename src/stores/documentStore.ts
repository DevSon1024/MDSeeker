import { create } from "zustand";
import {
  FileErrorResponse,
  inferFileType,
  LoadedDocument,
  OpenDocument,
} from "@/types/document";
import { MarkdownDocument, ParseError } from "@/types/markdown";
import {
  openMarkdownFileDialog,
  readMarkdownFile,
  saveDocumentAsToDisk,
  saveDocumentToDisk,
} from "@/services/documentService";
import { parseMarkdown } from "@/services/markdownService";
import { persistSession } from "@/services/settingsService";
import { useSettingsStore } from "./settingsStore";
import { useUIStore } from "./uiStore";
import { useRecentFilesStore } from "./recentFilesStore";

export interface DocumentState {
  // Multi-document collections
  documents: OpenDocument[];
  activeDocumentId: string | null;

  // Single-document backward compatibility projections (synced to active document)
  document: LoadedDocument | null;
  parsedDocument: MarkdownDocument | null;
  isLoading: boolean;
  isParsing: boolean;
  isDirty: boolean;
  isSaving: boolean;
  saveError: string | null;
  error: FileErrorResponse | null;
  parseError: ParseError | null;

  isDraggingOver: boolean;
  currentRequestId: number;

  // Actions
  openDocumentDialog: () => Promise<void>;
  loadDocumentByPath: (filePath: string) => Promise<string | null>;
  openDocument: (filePath: string) => Promise<string | null>;
  updateDocumentContent: (id: string, content: string) => void;
  saveDocument: (id?: string) => Promise<boolean>;
  saveDocumentAs: (id?: string) => Promise<boolean>;
  hasDirtyDocuments: () => boolean;
  closeDocument: (id?: string) => void;
  closeActiveDocument: () => void;
  closeOtherDocuments: (id: string) => void;
  closeTabsToTheRight: (id: string) => void;
  closeAllDocuments: () => void;
  setActiveDocument: (id: string) => void;
  getActiveDocument: () => OpenDocument | null;
  findDocumentByPath: (path: string) => OpenDocument | undefined;
  reorderDocuments: (fromIndex: number, toIndex: number) => void;
  updateDocumentScrollPosition: (id: string, mode: "reader" | "source", position: number) => void;
  activateNextTab: () => void;
  activatePreviousTab: () => void;
  activateTabByIndex: (index: number) => void;
  dismissError: (id?: string) => void;
  setIsDraggingOver: (isDragging: boolean) => void;
}

// Generation tracking per document to prevent stale async results from overwriting newer state
const documentGenerations = new Map<string, number>();

// Monotonic per-document parse revision & debounce timers for live editing
const parseRevisions = new Map<string, number>();
const parseDebounceTimers = new Map<string, ReturnType<typeof setTimeout>>();

function clearLiveParseTimer(id: string) {
  const existingTimer = parseDebounceTimers.get(id);
  if (existingTimer) {
    clearTimeout(existingTimer);
    parseDebounceTimers.delete(id);
  }
}

// In-flight loading promises to deduplicate rapid concurrent open requests
const inFlightLoadPromises = new Map<string, Promise<string | null>>();

// Scroll notification raf tracker
let scrollRafId: number | null = null;
const scheduleFrame =
  typeof requestAnimationFrame === "function"
    ? requestAnimationFrame
    : (cb: () => void) => setTimeout(cb, 16) as unknown as number;

export function normalizePath(p: string): string {
  return p.replace(/\\/g, "/").toLowerCase();
}

function maybePersistSession(documents: OpenDocument[], activeDocId: string | null) {
  try {
    const { behavior } = useSettingsStore.getState().settings;
    if (!behavior.restoreLastSession) return;
    const paths = documents
      .map((d) => d.canonicalPath)
      .filter((p) => p && p.trim().length > 0);
    const activeDoc = documents.find((d) => d.id === activeDocId);
    persistSession({
      version: 1,
      openPaths: paths,
      activePath: activeDoc?.canonicalPath || null,
      viewMode: useUIStore.getState().viewMode,
      timestamp: Date.now(),
    });
  } catch {
    // Gracefully ignore storage failures
  }
}

/**
 * Helper to compute synchronized active document state for backward compatibility.
 */
function syncActiveState(documents: OpenDocument[], activeDocumentId: string | null) {
  maybePersistSession(documents, activeDocumentId);
  const activeDoc = documents.find((d) => d.id === activeDocumentId) || null;

  if (!activeDoc) {
    return {
      documents,
      activeDocumentId: null,
      document: null,
      parsedDocument: null,
      isLoading: false,
      isParsing: false,
      isDirty: false,
      isSaving: false,
      saveError: null,
      error: null,
      parseError: null,
    };
  }

  // If the active document encountered a file error or has not loaded content, document is null
  const loadedDoc: LoadedDocument | null = activeDoc.error
    ? null
    : {
        canonicalPath: activeDoc.canonicalPath,
        fileName: activeDoc.fileName,
        fileExtension: activeDoc.fileExtension,
        fileSizeBytes: activeDoc.fileSizeBytes,
        lastModifiedTimestamp: activeDoc.lastModifiedTimestamp,
        rawContent: activeDoc.rawContent,
      };

  return {
    documents,
    activeDocumentId: activeDoc.id,
    document: loadedDoc,
    parsedDocument: activeDoc.parsedDocument,
    isLoading: activeDoc.isLoading,
    isParsing: activeDoc.isParsing,
    isDirty: activeDoc.isDirty,
    isSaving: !!activeDoc.isSaving,
    saveError: activeDoc.saveError ?? null,
    error: activeDoc.error,
    parseError: activeDoc.parseError,
  };
}

export const useDocumentStore = create<DocumentState>((set, get) => ({
  documents: [],
  activeDocumentId: null,

  document: null,
  parsedDocument: null,
  isLoading: false,
  isParsing: false,
  isDirty: false,
  isSaving: false,
  saveError: null,
  error: null,
  parseError: null,
  isDraggingOver: false,
  currentRequestId: 0,

  openDocumentDialog: async () => {
    try {
      const selectedPath = await openMarkdownFileDialog();
      if (!selectedPath) {
        return;
      }
      await get().loadDocumentByPath(selectedPath);
    } catch (err) {
      set({
        error: err as FileErrorResponse,
        isLoading: false,
      });
    }
  },

  loadDocumentByPath: async (filePath: string): Promise<string | null> => {
    return get().openDocument(filePath);
  },

  openDocument: async (filePath: string): Promise<string | null> => {
    const norm = normalizePath(filePath);

    // If an open operation for this exact path is already in flight, reuse its promise
    const inFlight = inFlightLoadPromises.get(norm);
    if (inFlight) {
      return inFlight;
    }

    const loadPromise = (async () => {
      // 1. Duplicate Path Detection
      const existing = get().documents.find(
        (d) => normalizePath(d.canonicalPath) === norm || normalizePath(d.id) === norm
      );

      if (existing) {
        get().setActiveDocument(existing.id);
        return existing.id;
      }

      // 2. Create placeholder document in loading state with tracking generation
      const docId = filePath;
      const generation = (documentGenerations.get(docId) || 0) + 1;
      documentGenerations.set(docId, generation);

      const rawFileName = filePath.split(/[/\\]/).pop() || filePath;
      const rawExtension = rawFileName.includes(".") ? rawFileName.split(".").pop() || "" : "";

      const newDoc: OpenDocument = {
        id: docId,
        canonicalPath: filePath,
        fileName: rawFileName,
        fileExtension: rawExtension,
        fileType: inferFileType(rawExtension, rawFileName),
        fileSizeBytes: 0,
        lastModifiedTimestamp: null,
        rawContent: "",
        savedContent: "",
        parsedDocument: null,
        isLoading: true,
        isParsing: false,
        isDirty: false,
        isSaving: false,
        saveError: null,
        error: null,
        parseError: null,
        lastAccessedAt: Date.now(),
        readerScrollPosition: 0,
        sourceScrollPosition: 0,
        loadGeneration: generation,
      };

      const nextDocs = [...get().documents, newDoc];
      set(syncActiveState(nextDocs, docId));

      const requestId = get().currentRequestId + 1;
      set({ currentRequestId: requestId });

      // 3. Load file via Rust file manager
      try {
        const loaded = await readMarkdownFile(filePath);

        // Concurrency check: Verify file wasn't closed or superseded while reading
        if (
          documentGenerations.get(docId) !== generation ||
          !get().documents.some((d) => d.id === docId)
        ) {
          return null;
        }

        // Record in recent files store
        useRecentFilesStore.getState().addRecentFile(loaded.canonicalPath, loaded.fileName);

        // Check if canonical path matches another open document
        const canonicalNorm = normalizePath(loaded.canonicalPath);
        const duplicateCanonical = get().documents.find(
          (d) => d.id !== docId && normalizePath(d.canonicalPath) === canonicalNorm
        );

        if (duplicateCanonical) {
          // Remove temporary placeholder and activate existing
          const cleaned = get().documents.filter((d) => d.id !== docId);
          set(syncActiveState(cleaned, duplicateCanonical.id));
          return duplicateCanonical.id;
        }

        const resolvedType = inferFileType(loaded.fileExtension, loaded.fileName);
        const shouldParseMarkdown = resolvedType === "markdown" || resolvedType === "mdx";

        // Update document with loaded file details
        const updatedDocs = get().documents.map((d) => {
          if (d.id === docId) {
            return {
              ...d,
              canonicalPath: loaded.canonicalPath,
              fileName: loaded.fileName,
              fileExtension: loaded.fileExtension,
              fileType: resolvedType,
              fileSizeBytes: loaded.fileSizeBytes,
              lastModifiedTimestamp: loaded.lastModifiedTimestamp,
              rawContent: loaded.rawContent,
              savedContent: loaded.rawContent,
              isLoading: false,
              isParsing: shouldParseMarkdown,
              isDirty: false,
              isSaving: false,
              saveError: null,
              error: null,
            };
          }
          return d;
        });

        set(syncActiveState(updatedDocs, get().activeDocumentId));

        if (!shouldParseMarkdown) {
          return docId;
        }

        // 4. Asynchronously parse Markdown / MDX AST
        const isMdx = loaded.fileExtension.toLowerCase() === "mdx";
        try {
          const parsed = await parseMarkdown(loaded.rawContent, isMdx ? { mdx: true } : undefined);
          // Concurrency check: Verify generation hasn't changed and document still exists
          if (
            documentGenerations.get(docId) === generation &&
            get().documents.some((d) => d.id === docId)
          ) {
            const docsWithAst = get().documents.map((d) => {
              if (d.id === docId) {
                return {
                  ...d,
                  parsedDocument: parsed,
                  isParsing: false,
                  parseError: null,
                };
              }
              return d;
            });
            set(syncActiveState(docsWithAst, get().activeDocumentId));
          }
        } catch (parseErr) {
          if (
            documentGenerations.get(docId) === generation &&
            get().documents.some((d) => d.id === docId)
          ) {
            const docsWithError = get().documents.map((d) => {
              if (d.id === docId) {
                return {
                  ...d,
                  parsedDocument: null,
                  isParsing: false,
                  parseError: parseErr as ParseError,
                };
              }
              return d;
            });
            set(syncActiveState(docsWithError, get().activeDocumentId));
          }
        }

        return docId;
      } catch (readErr) {
        // Concurrency check: Only display error if document is still open and matches generation
        if (
          documentGenerations.get(docId) === generation &&
          get().documents.some((d) => d.id === docId)
        ) {
          const docsWithErr = get().documents.map((d) => {
            if (d.id === docId) {
              return {
                ...d,
                isLoading: false,
                isParsing: false,
                error: readErr as FileErrorResponse,
              };
            }
            return d;
          });
          set(syncActiveState(docsWithErr, get().activeDocumentId));
        }
        return docId;
      }
    })();

    inFlightLoadPromises.set(norm, loadPromise);
    try {
      return await loadPromise;
    } finally {
      inFlightLoadPromises.delete(norm);
    }
  },

  setActiveDocument: (id: string) => {
    const doc = get().documents.find((d) => d.id === id);
    if (!doc) return;

    const updated = get().documents.map((d) =>
      d.id === id ? { ...d, lastAccessedAt: Date.now() } : d
    );
    set(syncActiveState(updated, id));
  },

  updateDocumentContent: (id: string, content: string) => {
    const targetDoc = get().documents.find((d) => d.id === id);
    if (!targetDoc) return;

    if (targetDoc.rawContent === content) return;

    const nextRevision = (parseRevisions.get(id) || 0) + 1;
    parseRevisions.set(id, nextRevision);
    clearLiveParseTimer(id);

    const isDirty = content !== targetDoc.savedContent;
    const isMarkdownOrMdx = targetDoc.fileType === "markdown" || targetDoc.fileType === "mdx";
    const isMdx = targetDoc.fileType === "mdx";

    const updated = get().documents.map((d) =>
      d.id === id
        ? {
            ...d,
            rawContent: content,
            isDirty,
            saveError: null,
          }
        : d
    );
    set(syncActiveState(updated, get().activeDocumentId));

    if (!isMarkdownOrMdx) return;

    const timer = setTimeout(async () => {
      parseDebounceTimers.delete(id);
      if (parseRevisions.get(id) !== nextRevision) return;
      if (!get().documents.some((d) => d.id === id)) return;

      try {
        const parsed = await parseMarkdown(content, isMdx ? { mdx: true } : undefined);
        if (
          parseRevisions.get(id) === nextRevision &&
          get().documents.some((d) => d.id === id)
        ) {
          const docsWithAst = get().documents.map((d) =>
            d.id === id
              ? {
                  ...d,
                  parsedDocument: parsed,
                  isParsing: false,
                  parseError: null,
                }
              : d
          );
          set(syncActiveState(docsWithAst, get().activeDocumentId));
        }
      } catch (parseErr) {
        if (
          parseRevisions.get(id) === nextRevision &&
          get().documents.some((d) => d.id === id)
        ) {
          const docsWithError = get().documents.map((d) =>
            d.id === id
              ? {
                  ...d,
                  parseError: parseErr as ParseError,
                  isParsing: false,
                }
              : d
          );
          set(syncActiveState(docsWithError, get().activeDocumentId));
        }
      }
    }, 150);

    parseDebounceTimers.set(id, timer);
  },

  saveDocument: async (id?: string): Promise<boolean> => {
    const targetId = id || get().activeDocumentId;
    if (!targetId) return false;

    const targetDoc = get().documents.find((d) => d.id === targetId);
    if (!targetDoc) return false;

    const contentSnapshot = targetDoc.rawContent;
    const savingDocs = get().documents.map((d) =>
      d.id === targetId ? { ...d, isSaving: true, saveError: null } : d
    );
    set(syncActiveState(savingDocs, get().activeDocumentId));

    try {
      const meta = await saveDocumentToDisk(targetDoc.canonicalPath, contentSnapshot);
      const savedDocs = get().documents.map((d) => {
        if (d.id !== targetId) return d;
        return {
          ...d,
          canonicalPath: meta.canonical_path,
          fileName: meta.file_name,
          fileExtension: meta.file_extension,
          fileType: inferFileType(meta.file_extension, meta.file_name),
          fileSizeBytes: meta.file_size_bytes,
          lastModifiedTimestamp: meta.last_modified_timestamp,
          savedContent: contentSnapshot,
          isDirty: d.rawContent !== contentSnapshot,
          isSaving: false,
          saveError: null,
        };
      });
      set(syncActiveState(savedDocs, get().activeDocumentId));
      return true;
    } catch (err) {
      const message =
        err && typeof err === "object" && "message" in err
          ? String((err as FileErrorResponse).message)
          : err instanceof Error
          ? err.message
          : "Failed to save document.";
      const failedDocs = get().documents.map((d) =>
        d.id === targetId ? { ...d, isSaving: false, saveError: message } : d
      );
      set(syncActiveState(failedDocs, get().activeDocumentId));
      return false;
    }
  },

  saveDocumentAs: async (id?: string): Promise<boolean> => {
    const targetId = id || get().activeDocumentId;
    if (!targetId) return false;

    const targetDoc = get().documents.find((d) => d.id === targetId);
    if (!targetDoc) return false;

    const contentSnapshot = targetDoc.rawContent;
    const savingDocs = get().documents.map((d) =>
      d.id === targetId ? { ...d, isSaving: true, saveError: null } : d
    );
    set(syncActiveState(savingDocs, get().activeDocumentId));

    try {
      const meta = await saveDocumentAsToDisk(
        contentSnapshot,
        targetDoc.canonicalPath,
        targetDoc.fileType
      );
      if (!meta) {
        const canceledDocs = get().documents.map((d) =>
          d.id === targetId ? { ...d, isSaving: false } : d
        );
        set(syncActiveState(canceledDocs, get().activeDocumentId));
        return false;
      }

      useRecentFilesStore.getState().addRecentFile(meta.canonical_path, meta.file_name);

      const savedDocs = get().documents.map((d) => {
        if (d.id !== targetId) return d;
        return {
          ...d,
          canonicalPath: meta.canonical_path,
          fileName: meta.file_name,
          fileExtension: meta.file_extension,
          fileType: inferFileType(meta.file_extension, meta.file_name),
          fileSizeBytes: meta.file_size_bytes,
          lastModifiedTimestamp: meta.last_modified_timestamp,
          savedContent: contentSnapshot,
          isDirty: d.rawContent !== contentSnapshot,
          isSaving: false,
          saveError: null,
        };
      });
      set(syncActiveState(savedDocs, get().activeDocumentId));
      return true;
    } catch (err) {
      const message =
        err && typeof err === "object" && "message" in err
          ? String((err as FileErrorResponse).message)
          : err instanceof Error
          ? err.message
          : "Failed to save document.";
      const failedDocs = get().documents.map((d) =>
        d.id === targetId ? { ...d, isSaving: false, saveError: message } : d
      );
      set(syncActiveState(failedDocs, get().activeDocumentId));
      return false;
    }
  },

  hasDirtyDocuments: (): boolean => {
    return get().documents.some((d) => d.isDirty);
  },

  getActiveDocument: (): OpenDocument | null => {
    return get().documents.find((d) => d.id === get().activeDocumentId) || null;
  },

  findDocumentByPath: (path: string): OpenDocument | undefined => {
    const norm = normalizePath(path);
    return get().documents.find(
      (d) => normalizePath(d.canonicalPath) === norm || normalizePath(d.id) === norm
    );
  },

  closeDocument: (id?: string) => {
    const { documents, activeDocumentId } = get();

    // Legacy fallback: if documents array is empty but legacy document exists, clear it
    if (documents.length === 0) {
      set({
        documents: [],
        activeDocumentId: null,
        document: null,
        parsedDocument: null,
        isLoading: false,
        isParsing: false,
        error: null,
        parseError: null,
      });
      return;
    }

    const targetId = id || activeDocumentId;
    if (!targetId) return;

    const targetIndex = documents.findIndex((d) => d.id === targetId);
    if (targetIndex === -1) {
      set({
        document: null,
        parsedDocument: null,
        error: null,
        parseError: null,
      });
      return;
    }

    const remaining = documents.filter((d) => d.id !== targetId);

    // If closing active document, select left neighbor if available, else first tab
    let nextActiveId: string | null = activeDocumentId;
    if (targetId === activeDocumentId) {
      if (remaining.length === 0) {
        nextActiveId = null;
      } else {
        const nextIndex = targetIndex > 0 ? targetIndex - 1 : 0;
        nextActiveId = remaining[nextIndex].id;
      }
    }

    documentGenerations.delete(targetId);
    parseRevisions.delete(targetId);
    clearLiveParseTimer(targetId);
    set(syncActiveState(remaining, nextActiveId));
  },

  closeActiveDocument: () => {
    const activeId = get().activeDocumentId;
    if (activeId) {
      get().closeDocument(activeId);
    }
  },

  closeOtherDocuments: (id: string) => {
    const keepDoc = get().documents.find((d) => d.id === id);
    if (!keepDoc) return;
    set(syncActiveState([keepDoc], id));
  },

  closeTabsToTheRight: (id: string) => {
    const { documents, activeDocumentId } = get();
    const idx = documents.findIndex((d) => d.id === id);
    if (idx === -1) return;

    const kept = documents.slice(0, idx + 1);
    const activeStillKept = kept.some((d) => d.id === activeDocumentId);
    const nextActiveId = activeStillKept ? activeDocumentId : id;

    set(syncActiveState(kept, nextActiveId));
  },

  closeAllDocuments: () => {
    documentGenerations.clear();
    parseRevisions.clear();
    for (const timer of parseDebounceTimers.values()) {
      clearTimeout(timer);
    }
    parseDebounceTimers.clear();
    set(syncActiveState([], null));
  },

  reorderDocuments: (fromIndex: number, toIndex: number) => {
    const { documents, activeDocumentId } = get();
    if (
      fromIndex < 0 ||
      fromIndex >= documents.length ||
      toIndex < 0 ||
      toIndex >= documents.length ||
      fromIndex === toIndex
    ) {
      return;
    }

    const reordered = [...documents];
    const [moved] = reordered.splice(fromIndex, 1);
    reordered.splice(toIndex, 0, moved);

    set(syncActiveState(reordered, activeDocumentId));
  },

  updateDocumentScrollPosition: (id: string, mode: "reader" | "source", position: number) => {
    // 1. Immediately record position in in-memory document record
    const targetDoc = get().documents.find((d) => d.id === id);
    if (!targetDoc) return;

    if (mode === "reader") {
      targetDoc.readerScrollPosition = position;
    } else {
      targetDoc.sourceScrollPosition = position;
    }

    // 2. Schedule single throttled RAF update to avoid render storms during active scrolling
    if (scrollRafId === null) {
      scrollRafId = scheduleFrame(() => {
        scrollRafId = null;
        set((state) => ({
          documents: [...state.documents],
        }));
      });
    }
  },

  activateNextTab: () => {
    const { documents, activeDocumentId } = get();
    if (documents.length <= 1) return;

    const currentIndex = documents.findIndex((d) => d.id === activeDocumentId);
    const nextIndex = (currentIndex + 1) % documents.length;
    get().setActiveDocument(documents[nextIndex].id);
  },

  activatePreviousTab: () => {
    const { documents, activeDocumentId } = get();
    if (documents.length <= 1) return;

    const currentIndex = documents.findIndex((d) => d.id === activeDocumentId);
    const prevIndex = (currentIndex - 1 + documents.length) % documents.length;
    get().setActiveDocument(documents[prevIndex].id);
  },

  activateTabByIndex: (index: number) => {
    const { documents } = get();
    if (documents.length === 0) return;

    // Ctrl+9 selects the last tab if there are 9 or more tabs
    if (index === 8 && documents.length >= 9) {
      get().setActiveDocument(documents[documents.length - 1].id);
      return;
    }

    if (index >= 0 && index < documents.length) {
      get().setActiveDocument(documents[index].id);
    }
  },

  dismissError: (id?: string) => {
    const targetId = id || get().activeDocumentId;
    if (!targetId) {
      set({ error: null, parseError: null });
      return;
    }

    const updated = get().documents.map((d) =>
      d.id === targetId ? { ...d, error: null, parseError: null } : d
    );
    set(syncActiveState(updated, get().activeDocumentId));
  },

  setIsDraggingOver: (isDragging: boolean) => {
    set({ isDraggingOver: isDragging });
  },
}));
