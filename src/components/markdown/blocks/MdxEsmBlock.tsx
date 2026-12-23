import React, { useState } from "react";
import { ChevronDown, ChevronRight, FileCode2 } from "lucide-react";
import { MdxEsmBlock as MdxEsmBlockType } from "@/types/markdown";

interface MdxEsmBlockProps {
  node: MdxEsmBlockType;
}

/**
 * Renders top-level MDX ESM import/export statements in a compact, collapsible badge/block
 * so they remain inspectable without cluttering the reading flow. Never executes code.
 */
export const MdxEsmBlock: React.FC<MdxEsmBlockProps> = ({ node }) => {
  const [expanded, setExpanded] = useState(false);

  const lines = node.code.split("\n");
  const firstLine = lines[0]?.trim() || "";
  const isExport = firstLine.startsWith("export");
  const summaryLabel =
    lines.length > 1 ? `${firstLine} (+${lines.length - 1} lines)` : firstLine;

  return (
    <div className="my-2 rounded-[var(--fluent-radius-md)] border border-[var(--fluent-border-subtle)] bg-[var(--fluent-bg-card)] overflow-hidden text-[11.5px]">
      <button
        type="button"
        onClick={() => setExpanded((v) => !v)}
        aria-expanded={expanded}
        className="w-full flex items-center justify-between gap-2 px-3 py-1.5 text-left hover:bg-[var(--fluent-bg-subtle-hover)] transition-colors"
      >
        <div className="flex items-center gap-2 min-w-0">
          <FileCode2 className="w-3.5 h-3.5 text-[var(--fluent-accent)] flex-shrink-0" />
          <span className="px-1.5 py-0.2 rounded-[var(--fluent-radius-xs)] bg-[var(--fluent-accent-subtle)] text-[var(--fluent-accent)] font-mono text-[10px] font-semibold uppercase flex-shrink-0">
            {isExport ? "MDX Export" : "MDX Import"}
          </span>
          <span className="font-mono text-[var(--fluent-text-secondary)] truncate">
            {summaryLabel}
          </span>
        </div>
        {expanded ? (
          <ChevronDown className="w-3.5 h-3.5 text-[var(--fluent-text-tertiary)] flex-shrink-0" />
        ) : (
          <ChevronRight className="w-3.5 h-3.5 text-[var(--fluent-text-tertiary)] flex-shrink-0" />
        )}
      </button>

      {expanded && (
        <pre className="px-3 py-2 text-[11px] font-mono text-[var(--fluent-text-secondary)] bg-[var(--fluent-bg-subtle-hover)] border-t border-[var(--fluent-border-subtle)] overflow-x-auto whitespace-pre">
          {node.code}
        </pre>
      )}
    </div>
  );
};
