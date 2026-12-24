import { useRef, useImperativeHandle, forwardRef, useState, useEffect, useMemo, useCallback } from "react";
import { useUIStore } from "@/stores/uiStore";
import { useDocumentStore } from "@/stores/documentStore";
import { SourceToolbar } from "./SourceToolbar";
import { useSourceEditor, SourceEditorHandle } from "./hooks/useSourceEditor";
import { SourceLanguage } from "./SourceEditorExtensions";
import { ReaderSearchBar } from "@/components/reader/ReaderSearchBar";

export interface MarkdownSourceEditorProps {
  content: string;
  fileName?: string;
  language?: SourceLanguage;
  onChange?: (content: string) => void;
  onScroll?: (scrollTop: number, scrollHeight: number, clientHeight: number) => void;
  showSyncToggle?: boolean;
  isSyncEnabled?: boolean;
  onToggleSync?: () => void;
}

export const MarkdownSourceEditor = forwardRef<SourceEditorHandle, MarkdownSourceEditorProps>(
  function MarkdownSourceEditor(
    {
      content,
      fileName,
      language = "markdown",
      onChange,
      onScroll,
      showSyncToggle,
      isSyncEnabled,
      onToggleSync,
    },
    ref
  ) {
    const containerRef = useRef<HTMLDivElement>(null);
    const { theme } = useUIStore();

    // Check system preference dynamically
    const [isDark, setIsDark] = useState(() => {
      if (typeof document === "undefined") return false;
      if (theme === "dark") return true;
      if (theme === "light") return false;
      return window.matchMedia("(prefers-color-scheme: dark)").matches;
    });

    useEffect(() => {
      if (theme === "dark") {
        setIsDark(true);
      } else if (theme === "light") {
        setIsDark(false);
      } else {
        const media = window.matchMedia("(prefers-color-scheme: dark)");
        setIsDark(media.matches);
        const listener = (e: MediaQueryListEvent) => setIsDark(e.matches);
        media.addEventListener("change", listener);
        return () => media.removeEventListener("change", listener);
      }
    }, [theme]);

    const activeDocumentId = useDocumentStore((s) => s.activeDocumentId);
    const getActiveDocument = useDocumentStore((s) => s.getActiveDocument);
    const updateDocumentScrollPosition = useDocumentStore((s) => s.updateDocumentScrollPosition);
    const updateDocumentContent = useDocumentStore((s) => s.updateDocumentContent);
    const saveDocument = useDocumentStore((s) => s.saveDocument);
    const saveDocumentAs = useDocumentStore((s) => s.saveDocumentAs);
    const isDirty = useDocumentStore((s) => s.isDirty);
    const isSaving = useDocumentStore((s) => s.isSaving);
    const isSearchOpen = useUIStore((s) => s.isSearchOpen);
    const toggleSearch = useUIStore((s) => s.toggleSearch);

    const handleContentChange = useCallback(
      (nextText: string) => {
        if (onChange) {
          onChange(nextText);
        } else if (activeDocumentId) {
          updateDocumentContent(activeDocumentId, nextText);
        }
      },
      [onChange, activeDocumentId, updateDocumentContent]
    );

    const handleFormatJson = useCallback((): string | null => {
      try {
        const parsed = JSON.parse(content);
        handleContentChange(JSON.stringify(parsed, null, 2));
        return null;
      } catch (err) {
        return err instanceof Error ? err.message : "Invalid JSON syntax";
      }
    }, [content, handleContentChange]);

    const handleMinifyJson = useCallback((): string | null => {
      try {
        const parsed = JSON.parse(content);
        handleContentChange(JSON.stringify(parsed));
        return null;
      } catch (err) {
        return err instanceof Error ? err.message : "Invalid JSON syntax";
      }
    }, [content, handleContentChange]);

    const validateSvgXml = useCallback((raw: string): string | null => {
      const parser = new DOMParser();
      const doc = parser.parseFromString(raw, "image/svg+xml");
      const errNode = doc.querySelector("parsererror");
      if (errNode) {
        return errNode.textContent?.trim() || "Malformed SVG XML";
      }
      return null;
    }, []);

    const handleFormatSvg = useCallback((): string | null => {
      const err = validateSvgXml(content);
      if (err) return err;

      // Pretty-print valid XML with 2-space indentation
      const tokens = content
        .replace(/>\s+</g, ">\n<")
        .trim()
        .split("\n");
      let indent = 0;
      const formatted: string[] = [];

      for (const rawLine of tokens) {
        const line = rawLine.trim();
        if (!line) continue;

        if (line.startsWith("</")) {
          indent = Math.max(0, indent - 1);
        }

        formatted.push(`${"  ".repeat(indent)}${line}`);

        const isOpening =
          line.startsWith("<") &&
          !line.startsWith("</") &&
          !line.startsWith("<?") &&
          !line.startsWith("<!") &&
          !line.endsWith("/>") &&
          !line.includes("</");

        if (isOpening) {
          indent++;
        }
      }

      handleContentChange(formatted.join("\n"));
      return null;
    }, [content, validateSvgXml, handleContentChange]);

    const handleMinifySvg = useCallback((): string | null => {
      const err = validateSvgXml(content);
      if (err) return err;

      const minified = content
        .replace(/>\s+</g, "><")
        .replace(/\s{2,}/g, " ")
        .trim();
      handleContentChange(minified);
      return null;
    }, [content, validateSvgXml, handleContentChange]);

    const handleScroll = useCallback(
      (scrollTop: number, scrollHeight: number, clientHeight: number) => {
        if (activeDocumentId) {
          updateDocumentScrollPosition(activeDocumentId, "source", scrollTop);
        }
        if (onScroll) {
          onScroll(scrollTop, scrollHeight, clientHeight);
        }
      },
      [activeDocumentId, updateDocumentScrollPosition, onScroll]
    );

    const handle = useSourceEditor({
      containerRef,
      content,
      isDark,
      language,
      documentId: activeDocumentId,
      onChange: handleContentChange,
      onScroll: handleScroll,
    });

    useImperativeHandle(ref, () => handle, [handle]);

    const lastRestoredDocIdRef = useRef<string | null>(null);

    // Restore scroll position only when switching to a different document
    useEffect(() => {
      if (!activeDocumentId || lastRestoredDocIdRef.current === activeDocumentId) return;
      lastRestoredDocIdRef.current = activeDocumentId;
      const activeDoc = getActiveDocument();
      if (activeDoc && typeof activeDoc.sourceScrollPosition === "number") {
        handle.scrollToPosition(activeDoc.sourceScrollPosition);
      }
    }, [activeDocumentId, getActiveDocument, handle]);

    const lineCount = useMemo(() => {
      return content.length === 0 ? 0 : content.split("\n").length;
    }, [content]);

    return (
      <div
        role="region"
        aria-label="Markdown source inspection viewer"
        className="flex-1 flex flex-col h-full w-full overflow-hidden bg-[var(--fluent-bg-window)] select-text relative"
      >
        {/* Contextual Source Toolbar */}
        <SourceToolbar
          fileName={fileName}
          language={language}
          lineCount={lineCount}
          charCount={content.length}
          rawContent={content}
          isDirty={isDirty}
          isSaving={isSaving}
          onSave={activeDocumentId ? () => void saveDocument(activeDocumentId) : undefined}
          onSaveAs={activeDocumentId ? () => void saveDocumentAs(activeDocumentId) : undefined}
          onFormatJson={language === "json" ? handleFormatJson : undefined}
          onMinifyJson={language === "json" ? handleMinifyJson : undefined}
          onFormatSvg={language === "svg" ? handleFormatSvg : undefined}
          onMinifySvg={language === "svg" ? handleMinifySvg : undefined}
          showSyncToggle={showSyncToggle}
          isSyncEnabled={isSyncEnabled}
          onToggleSync={onToggleSync}
        />

        {/* Source Mode Floating Search Bar */}
        <div className="relative flex-1 h-full overflow-hidden">
          <ReaderSearchBar
            editorView={handle.getView()}
            isOpen={isSearchOpen}
            onClose={toggleSearch}
            showAdvancedOptions={true}
          />

          {/* CodeMirror Mounting Container */}
          <div
            ref={containerRef}
            className="w-full h-full overflow-hidden cursor-text font-mono"
          />
        </div>
      </div>
    );
  }
);
