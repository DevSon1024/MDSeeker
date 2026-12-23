import { useMemo } from "react";
import { FileText, FileJson, Eye, Braces, Table as TableIcon, Image as ImageIcon } from "lucide-react";
import { useUIStore } from "@/stores/uiStore";
import { useDocumentStore } from "@/stores/documentStore";
import { isCsvDocument, isJsonDocument, isMdxDocument, isSvgDocument } from "@/types/document";
import { parseJsonSafe } from "@/components/json/jsonGraphLayout";
import { parseCsvSafe } from "@/components/csv/csvParser";
import { parseAndSanitizeSvg } from "@/components/svg/svgUtils";
import { formatFileSize } from "@/components/workspace/EmptyWorkspace";
import { Tooltip } from "@/components/common/Tooltip";

export function StatusBar() {
  const { viewMode } = useUIStore();
  const { document, parsedDocument, isParsing, isDirty, isSaving, saveError } = useDocumentStore();

  const isJson = isJsonDocument(document);
  const isMdx = isMdxDocument(document);
  const isCsv = isCsvDocument(document);
  const isSvg = isSvgDocument(document);

  const jsonValid = useMemo(() => {
    if (!isJson || !document) return true;
    return parseJsonSafe(document.rawContent).ok;
  }, [isJson, document]);

  const csvStats = useMemo(() => {
    if (!isCsv || !document) return null;
    const parsed = parseCsvSafe(document.rawContent);
    return { rows: parsed.rows.length, cols: parsed.columnCount };
  }, [isCsv, document]);

  const svgValid = useMemo(() => {
    if (!isSvg || !document) return true;
    return parseAndSanitizeSvg(document.rawContent).ok;
  }, [isSvg, document]);

  const formattedMode = isJson && viewMode === "reading"
    ? "Visual"
    : viewMode.charAt(0).toUpperCase() + viewMode.slice(1);

  return (
    <footer
      aria-label="Application status bar"
      className="h-[var(--fluent-statusbar-height)] flex items-center justify-between px-3 border-t border-[var(--fluent-border-divider)] bg-[var(--fluent-bg-mica)] text-[var(--fluent-text-secondary)] text-[11px] select-none flex-shrink-0"
    >
      {/* Left: Document info */}
      <div className="flex items-center gap-2 max-w-sm truncate">
        {isJson ? (
          <FileJson className="w-3.5 h-3.5 flex-shrink-0 text-amber-500" />
        ) : isCsv ? (
          <TableIcon className="w-3.5 h-3.5 flex-shrink-0 text-emerald-500" />
        ) : isSvg ? (
          <ImageIcon className="w-3.5 h-3.5 flex-shrink-0 text-sky-500" />
        ) : (
          <FileText
            className={`w-3.5 h-3.5 flex-shrink-0 ${
              document ? "text-[var(--fluent-accent)]" : "text-[var(--fluent-text-tertiary)]"
            }`}
          />
        )}
        {document ? (
          <Tooltip content={document.canonicalPath} position="top">
            <span className="font-medium text-[var(--fluent-text-primary)] truncate cursor-default">
              {document.fileName}
            </span>
          </Tooltip>
        ) : (
          <span className="text-[var(--fluent-text-tertiary)] italic">
            No document loaded
          </span>
        )}
      </div>

      {/* Right: Word count, character count, view mode, encoding */}
      <div className="flex items-center gap-3">
        {/* Document size when loaded */}
        {document && (
          <>
            <span className="font-mono text-[var(--fluent-text-secondary)]">
              {formatFileSize(document.fileSizeBytes)}
            </span>
            <div className="h-3 w-[1px] bg-[var(--fluent-border-divider)]" />
          </>
        )}

        {/* Live parsed statistics or loading/empty state */}
        {isJson && document ? (
          <div className="hidden sm:flex items-center gap-2 text-[var(--fluent-text-secondary)]">
            <Braces className="w-3 h-3 text-[var(--fluent-accent)]" />
            <span>JSON</span>
            <span
              className={`px-1.5 py-0.2 rounded-[var(--fluent-radius-xs)] text-[10px] font-medium ${
                jsonValid
                  ? "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400"
                  : "bg-rose-500/10 text-rose-600 dark:text-rose-400"
              }`}
            >
              {jsonValid ? "Valid JSON" : "JSON Error"}
            </span>
            <span>·</span>
            <span>{document.rawContent.split("\n").length.toLocaleString()} lines</span>
            <span>·</span>
            <span>{document.rawContent.length.toLocaleString()} chars</span>
          </div>
        ) : isCsv && csvStats && document ? (
          <div className="hidden sm:flex items-center gap-2 text-[var(--fluent-text-secondary)]">
            <span className="px-1.5 py-0.2 rounded-[var(--fluent-radius-xs)] bg-[var(--fluent-accent-subtle)] text-[var(--fluent-accent)] font-mono text-[10px] font-semibold">
              CSV
            </span>
            <span>{csvStats.rows} × {csvStats.cols}</span>
            <span>·</span>
            <span>{document.rawContent.length.toLocaleString()} chars</span>
          </div>
        ) : isSvg && document ? (
          <div className="hidden sm:flex items-center gap-2 text-[var(--fluent-text-secondary)]">
            <span className="px-1.5 py-0.2 rounded-[var(--fluent-radius-xs)] bg-[var(--fluent-accent-subtle)] text-[var(--fluent-accent)] font-mono text-[10px] font-semibold">
              SVG
            </span>
            <span
              className={`px-1.5 py-0.2 rounded-[var(--fluent-radius-xs)] text-[10px] font-medium ${
                svgValid
                  ? "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400"
                  : "bg-rose-500/10 text-rose-600 dark:text-rose-400"
              }`}
            >
              {svgValid ? "Valid SVG" : "XML Error"}
            </span>
            <span>·</span>
            <span>{document.rawContent.split("\n").length.toLocaleString()} lines</span>
            <span>·</span>
            <span>{document.rawContent.length.toLocaleString()} chars</span>
          </div>
        ) : parsedDocument ? (
          <div className="hidden sm:flex items-center gap-2 text-[var(--fluent-text-secondary)]">
            {isMdx && (
              <>
                <span className="px-1.5 py-0.2 rounded-[var(--fluent-radius-xs)] bg-[var(--fluent-accent-subtle)] text-[var(--fluent-accent)] font-mono text-[10px] font-semibold">
                  MDX
                </span>
                <span>·</span>
              </>
            )}
            <span>{parsedDocument.metadata.wordCount.toLocaleString()} words</span>
            <span>·</span>
            <span>{parsedDocument.metadata.characterCount.toLocaleString()} chars</span>
            <span>·</span>
            <span>~{parsedDocument.metadata.readingTimeMinutes} min read</span>
          </div>
        ) : isParsing ? (
          <div className="hidden sm:flex items-center gap-2 text-[var(--fluent-accent)] italic animate-pulse">
            <span>Parsing document AST...</span>
          </div>
        ) : (
          <div className="hidden sm:flex items-center gap-2 text-[var(--fluent-text-tertiary)]">
            <span>— words</span>
            <span>·</span>
            <span>— characters</span>
            <span>·</span>
            <span>— min read</span>
          </div>
        )}

        <div className="h-3 w-[1px] bg-[var(--fluent-border-divider)] hidden sm:block" />

        {/* View Mode Indicator */}
        <div className="flex items-center gap-1.5 font-medium text-[var(--fluent-text-secondary)]">
          <Eye className="w-3 h-3 text-[var(--fluent-accent)]" />
          <span>{formattedMode} Mode</span>
        </div>

        <div className="h-3 w-[1px] bg-[var(--fluent-border-divider)]" />

        {document && (
          <>
            <span
              className={`text-[10.5px] font-medium ${
                saveError
                  ? "text-rose-500"
                  : isSaving
                  ? "text-[var(--fluent-accent)]"
                  : isDirty
                  ? "text-amber-500"
                  : "text-emerald-600 dark:text-emerald-400"
              }`}
              title={saveError || undefined}
            >
              {saveError ? "Save Failed" : isSaving ? "Saving..." : isDirty ? "Modified" : "Saved"}
            </span>
            <div className="h-3 w-[1px] bg-[var(--fluent-border-divider)]" />
          </>
        )}

        {/* Encoding standard Windows defaults */}
        <div className="text-[var(--fluent-text-tertiary)]">
          UTF-8
        </div>
      </div>
    </footer>
  );
}
