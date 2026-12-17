import React, { useState, useRef } from "react";
import { LoadedDocument } from "@/types/document";
import { ViewMode } from "@/stores/uiStore";
import { MarkdownSourceEditor } from "@/components/source/MarkdownSourceEditor";
import { JsonPreview } from "./JsonPreview";

interface JsonWorkspaceProps {
  document: LoadedDocument;
  viewMode: ViewMode;
}

export const JsonWorkspace: React.FC<JsonWorkspaceProps> = ({
  document,
  viewMode,
}) => {
  const [splitRatio, setSplitRatio] = useState(0.42);
  const [isDragging, setIsDragging] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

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
        {/* Left Pane: Live Editable JSON Source */}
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

        {/* Right Pane: Real-Time JSON Preview (Tree & Graph) */}
        <div
          style={{ width: `${(1 - splitRatio) * 100}%` }}
          className="h-full overflow-hidden flex flex-col min-w-[280px]"
        >
          <JsonPreview rawContent={document.rawContent} initialMode="tree" />
        </div>
      </div>
    );
  }

  // Default: Reading / Visual Mode
  return <JsonPreview rawContent={document.rawContent} initialMode="graph" />;
};
