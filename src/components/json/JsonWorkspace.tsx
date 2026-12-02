import React, { useMemo, useState, useRef } from "react";
import { AlertTriangle } from "lucide-react";
import { LoadedDocument } from "@/types/document";
import { ViewMode } from "@/stores/uiStore";
import { MarkdownSourceEditor } from "@/components/source/MarkdownSourceEditor";
import { JsonGraphVisualizer } from "./JsonGraphVisualizer";
import { parseJsonSafe } from "./jsonGraphLayout";

interface JsonWorkspaceProps {
  document: LoadedDocument;
  viewMode: ViewMode;
}

export const JsonWorkspace: React.FC<JsonWorkspaceProps> = ({
  document,
  viewMode,
}) => {
  const [splitRatio, setSplitRatio] = useState(0.38);
  const [isDragging, setIsDragging] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  const parsed = useMemo(() => {
    return parseJsonSafe(document.rawContent);
  }, [document.rawContent]);

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    setIsDragging(true);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isDragging || !containerRef.current) return;
    const rect = containerRef.current.getBoundingClientRect();
    if (rect.width <= 0) return;

    const minRatio = Math.max(0.2, 240 / rect.width);
    const maxRatio = Math.min(0.8, 1 - 280 / rect.width);
    const rawRatio = (e.clientX - rect.left) / rect.width;
    setSplitRatio(Math.max(minRatio, Math.min(rawRatio, maxRatio)));
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // Ignore
    }
    setIsDragging(false);
  };

  const renderGraphOrError = () => {
    if (!parsed.ok) {
      return (
        <div className="flex-1 flex flex-col items-center justify-center p-6 bg-[var(--fluent-bg-window)]">
          <div className="max-w-md w-full p-4 rounded-[var(--fluent-radius-lg)] bg-rose-500/10 border border-rose-500/30 text-[12px] space-y-2">
            <div className="flex items-center gap-2 font-semibold text-rose-600 dark:text-rose-400">
              <AlertTriangle className="w-4 h-4 flex-shrink-0" />
              <span>Invalid JSON Syntax</span>
            </div>
            <p className="text-[var(--fluent-text-primary)] font-mono text-[11.5px] break-words">
              {parsed.error}
            </p>
            <p className="text-[var(--fluent-text-secondary)] text-[11px]">
              Switch to Source or Split mode to inspect the raw JSON text.
            </p>
          </div>
        </div>
      );
    }

    return <JsonGraphVisualizer data={parsed.data} />;
  };

  if (viewMode === "source") {
    return (
      <MarkdownSourceEditor
        content={document.rawContent}
        fileName={document.fileName}
        language="json"
      />
    );
  }

  if (viewMode === "split") {
    return (
      <div
        ref={containerRef}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        className={`flex-1 flex overflow-hidden relative w-full h-full bg-[var(--fluent-bg-window)] ${
          isDragging ? "select-none cursor-col-resize" : ""
        }`}
      >
        {/* Left Pane: JSON Source Code */}
        <div
          style={{ width: `${splitRatio * 100}%` }}
          className="h-full overflow-hidden flex flex-col min-w-[240px] border-r border-[var(--fluent-border-divider)]"
        >
          <MarkdownSourceEditor
            content={document.rawContent}
            fileName={document.fileName}
            language="json"
          />
        </div>

        {/* Resizable Divider */}
        <div
          onPointerDown={handlePointerDown}
          role="separator"
          aria-orientation="vertical"
          aria-label="Resize JSON split panels"
          tabIndex={0}
          onKeyDown={(e) => {
            if (e.key === "ArrowLeft") {
              setSplitRatio((r) => Math.max(0.2, r - 0.05));
            } else if (e.key === "ArrowRight") {
              setSplitRatio((r) => Math.min(0.8, r + 0.05));
            }
          }}
          className={`w-1.5 hover:w-2 bg-[var(--fluent-border-divider)] hover:bg-[var(--fluent-accent)] transition-all cursor-col-resize select-none flex-shrink-0 z-10 flex items-center justify-center group focus:outline-none focus:ring-1 focus:ring-[var(--fluent-accent)] ${
            isDragging ? "bg-[var(--fluent-accent)] w-2" : ""
          }`}
        >
          <div className="w-0.5 h-6 bg-[var(--fluent-border-card)] group-hover:bg-white rounded-full transition-colors" />
        </div>

        {/* Right Pane: Interactive JSON Graph Visualizer */}
        <div
          style={{ width: `${(1 - splitRatio) * 100}%` }}
          className="h-full overflow-hidden flex flex-col min-w-[280px]"
        >
          {renderGraphOrError()}
        </div>
      </div>
    );
  }

  // Default: Reading / Visual Graph Mode
  return renderGraphOrError();
};
