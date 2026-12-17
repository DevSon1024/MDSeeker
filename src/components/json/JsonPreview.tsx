import React, { useState, useMemo, useRef, useEffect } from "react";
import {
  AlertTriangle,
  ChevronRight,
  ChevronDown,
  ChevronsDownUp,
  ChevronsUpDown,
  Network,
  ListTree,
  Braces,
} from "lucide-react";
import { detectColorSwatch, getJsonValueType, parseJsonSafe } from "./jsonGraphLayout";
import { JsonGraphVisualizer } from "./JsonGraphVisualizer";
import { Tooltip } from "@/components/common/Tooltip";

interface JsonPreviewProps {
  rawContent: string;
  initialMode?: "tree" | "graph";
}

interface TreeNodeProps {
  name?: string;
  value: unknown;
  depth: number;
  expandAllSignal: { mode: "expand" | "collapse" | "default"; version: number };
  isLast: boolean;
}

function getValueColorClass(type: string): string {
  switch (type) {
    case "string":
      return "text-emerald-700 dark:text-emerald-400";
    case "number":
      return "text-rose-600 dark:text-amber-400";
    case "boolean":
      return "text-sky-600 dark:text-sky-400";
    case "null":
      return "text-[var(--fluent-text-tertiary)] italic";
    default:
      return "text-[var(--fluent-text-primary)]";
  }
}

const JsonTreeNode: React.FC<TreeNodeProps> = ({
  name,
  value,
  depth,
  expandAllSignal,
  isLast,
}) => {
  const [isExpanded, setIsExpanded] = useState(depth < 2);

  useEffect(() => {
    if (expandAllSignal.mode === "expand") {
      setIsExpanded(true);
    } else if (expandAllSignal.mode === "collapse") {
      setIsExpanded(depth === 0);
    }
  }, [expandAllSignal, depth]);

  const valueType = getJsonValueType(value);
  const isContainer = valueType === "object" || valueType === "array";

  if (!isContainer) {
    const formatted =
      valueType === "string"
        ? `"${String(value)}"`
        : valueType === "null"
        ? "null"
        : String(value);
    const swatch = valueType === "string" ? detectColorSwatch(String(value)) : undefined;

    return (
      <div className="flex items-start gap-1.5 py-0.5 leading-5 font-mono text-[12.5px] hover:bg-[var(--fluent-bg-subtle-hover)] rounded-[var(--fluent-radius-xs)] px-1.5">
        {name !== undefined && (
          <span className="text-violet-600 dark:text-violet-400 font-medium flex-shrink-0">
            {name}:
          </span>
        )}
        {swatch && (
          <span
            className="inline-block w-3 h-3 rounded-xs border border-black/20 dark:border-white/25 flex-shrink-0 mt-1"
            style={{ backgroundColor: swatch }}
          />
        )}
        <span className={`break-all ${getValueColorClass(valueType)}`}>
          {formatted}
          {!isLast && <span className="text-[var(--fluent-text-tertiary)]">,</span>}
        </span>
      </div>
    );
  }

  const entries =
    valueType === "array"
      ? (value as unknown[]).map((v, i) => [String(i), v] as const)
      : Object.entries(value as Record<string, unknown>);
  const count = entries.length;
  const openBracket = valueType === "array" ? "[" : "{";
  const closeBracket = valueType === "array" ? "]" : "}";
  const countLabel =
    valueType === "array"
      ? `[${count} ${count === 1 ? "item" : "items"}]`
      : `{${count} ${count === 1 ? "key" : "keys"}}`;

  return (
    <div className="font-mono text-[12.5px] leading-5">
      <div
        role="button"
        tabIndex={0}
        onClick={() => count > 0 && setIsExpanded((v) => !v)}
        onKeyDown={(e) => {
          if ((e.key === "Enter" || e.key === " ") && count > 0) {
            e.preventDefault();
            setIsExpanded((v) => !v);
          }
        }}
        className={`flex items-center gap-1 py-0.5 px-1.5 rounded-[var(--fluent-radius-xs)] ${
          count > 0 ? "cursor-pointer hover:bg-[var(--fluent-bg-subtle-hover)]" : ""
        }`}
      >
        {count > 0 ? (
          isExpanded ? (
            <ChevronDown className="w-3.5 h-3.5 text-[var(--fluent-text-tertiary)] flex-shrink-0" />
          ) : (
            <ChevronRight className="w-3.5 h-3.5 text-[var(--fluent-text-tertiary)] flex-shrink-0" />
          )
        ) : (
          <span className="w-3.5 inline-block flex-shrink-0" />
        )}

        {name !== undefined && (
          <span className="text-violet-600 dark:text-violet-400 font-medium">
            {name}:
          </span>
        )}

        {!isExpanded || count === 0 ? (
          <span className="text-[var(--fluent-text-secondary)]">
            {count === 0 ? `${openBracket}${closeBracket}` : countLabel}
            {!isLast && <span className="text-[var(--fluent-text-tertiary)]">,</span>}
          </span>
        ) : (
          <span className="text-[var(--fluent-text-tertiary)]">
            {openBracket}
            <span className="ml-1.5 text-[10.5px] opacity-75">{countLabel}</span>
          </span>
        )}
      </div>

      {isExpanded && count > 0 && (
        <div className="pl-5 ml-2 border-l border-[var(--fluent-border-subtle)]">
          {entries.map(([k, v], idx) => (
            <JsonTreeNode
              key={`${k}-${idx}`}
              name={valueType === "array" ? `[${k}]` : k}
              value={v}
              depth={depth + 1}
              expandAllSignal={expandAllSignal}
              isLast={idx === entries.length - 1}
            />
          ))}
          <div className="px-1.5 text-[var(--fluent-text-tertiary)]">
            {closeBracket}
            {!isLast && ","}
          </div>
        </div>
      )}
    </div>
  );
};

export const JsonPreview: React.FC<JsonPreviewProps> = ({
  rawContent,
  initialMode = "tree",
}) => {
  const [previewMode, setPreviewMode] = useState<"tree" | "graph">(initialMode);
  const [expandAllSignal, setExpandAllSignal] = useState<{
    mode: "expand" | "collapse" | "default";
    version: number;
  }>({ mode: "default", version: 0 });

  const lastValidRef = useRef<{ hasValue: boolean; data: unknown }>({
    hasValue: false,
    data: null,
  });

  const parsed = useMemo(() => parseJsonSafe(rawContent), [rawContent]);

  if (parsed.ok) {
    lastValidRef.current = { hasValue: true, data: parsed.data };
  }

  const displayData = parsed.ok ? parsed.data : lastValidRef.current.data;
  const hasDisplayData = parsed.ok || lastValidRef.current.hasValue;
  const isStale = !parsed.ok && lastValidRef.current.hasValue;

  return (
    <div className="flex-1 flex flex-col h-full w-full overflow-hidden bg-[var(--fluent-bg-window)] text-[var(--fluent-text-primary)]">
      {/* Preview Header */}
      <div className="h-[34px] flex items-center justify-between px-3 border-b border-[var(--fluent-border-divider)] bg-[var(--fluent-bg-mica)] text-[11px] select-none flex-shrink-0">
        <div className="flex items-center gap-2">
          <Braces className="w-3.5 h-3.5 text-[var(--fluent-accent)]" />
          <span className="font-medium text-[var(--fluent-text-primary)]">JSON Preview</span>
          <span
            className={`px-1.5 py-0.5 rounded-[var(--fluent-radius-xs)] text-[10px] font-medium ${
              parsed.ok
                ? "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400"
                : "bg-rose-500/10 text-rose-600 dark:text-rose-400"
            }`}
          >
            {parsed.ok ? "Valid JSON" : "JSON Error"}
          </span>
        </div>

        <div className="flex items-center gap-1.5">
          {previewMode === "tree" && hasDisplayData && (
            <>
              <Tooltip content="Expand all nodes" position="bottom">
                <button
                  type="button"
                  onClick={() =>
                    setExpandAllSignal((s) => ({ mode: "expand", version: s.version + 1 }))
                  }
                  aria-label="Expand all JSON nodes"
                  className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-[var(--fluent-radius-sm)] border border-[var(--fluent-border-subtle)] bg-[var(--fluent-bg-card)] hover:bg-[var(--fluent-bg-subtle-hover)] text-[10.5px] text-[var(--fluent-text-secondary)] hover:text-[var(--fluent-text-primary)] transition-colors"
                >
                  <ChevronsUpDown className="w-3 h-3" />
                  <span className="hidden sm:inline">Expand All</span>
                </button>
              </Tooltip>
              <Tooltip content="Collapse all nodes" position="bottom">
                <button
                  type="button"
                  onClick={() =>
                    setExpandAllSignal((s) => ({ mode: "collapse", version: s.version + 1 }))
                  }
                  aria-label="Collapse all JSON nodes"
                  className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-[var(--fluent-radius-sm)] border border-[var(--fluent-border-subtle)] bg-[var(--fluent-bg-card)] hover:bg-[var(--fluent-bg-subtle-hover)] text-[10.5px] text-[var(--fluent-text-secondary)] hover:text-[var(--fluent-text-primary)] transition-colors"
                >
                  <ChevronsDownUp className="w-3 h-3" />
                  <span className="hidden sm:inline">Collapse All</span>
                </button>
              </Tooltip>
            </>
          )}

          {/* Tree / Graph Toggle */}
          <div className="flex items-center bg-[var(--fluent-bg-subtle-hover)] border border-[var(--fluent-border-subtle)] p-0.5 rounded-[var(--fluent-radius-sm)] ml-1">
            <button
              type="button"
              onClick={() => setPreviewMode("tree")}
              aria-pressed={previewMode === "tree"}
              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-[var(--fluent-radius-xs)] text-[10.5px] font-medium transition-colors ${
                previewMode === "tree"
                  ? "bg-[var(--fluent-bg-card)] text-[var(--fluent-text-primary)] shadow-2xs"
                  : "text-[var(--fluent-text-secondary)] hover:text-[var(--fluent-text-primary)]"
              }`}
            >
              <ListTree className="w-3 h-3" />
              <span>Tree</span>
            </button>
            <button
              type="button"
              onClick={() => setPreviewMode("graph")}
              aria-pressed={previewMode === "graph"}
              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-[var(--fluent-radius-xs)] text-[10.5px] font-medium transition-colors ${
                previewMode === "graph"
                  ? "bg-[var(--fluent-bg-card)] text-[var(--fluent-text-primary)] shadow-2xs"
                  : "text-[var(--fluent-text-secondary)] hover:text-[var(--fluent-text-primary)]"
              }`}
            >
              <Network className="w-3 h-3" />
              <span>Graph</span>
            </button>
          </div>
        </div>
      </div>

      {/* Non-blocking Invalid JSON Banner */}
      {!parsed.ok && (
        <div
          role="alert"
          className="px-3 py-2 bg-rose-500/10 border-b border-rose-500/30 flex items-center gap-2 text-[11.5px] text-rose-600 dark:text-rose-400 flex-shrink-0"
        >
          <AlertTriangle className="w-3.5 h-3.5 flex-shrink-0" />
          <span className="font-semibold flex-shrink-0">Invalid JSON Syntax:</span>
          <span className="font-mono truncate" title={parsed.error}>
            {parsed.error}
          </span>
          {isStale && (
            <span className="ml-auto text-[10.5px] text-[var(--fluent-text-secondary)] italic flex-shrink-0">
              Showing last valid preview
            </span>
          )}
        </div>
      )}

      {/* Preview Body */}
      {!hasDisplayData ? (
        <div className="flex-1 flex flex-col items-center justify-center p-6 text-center text-[12px] text-[var(--fluent-text-secondary)]">
          <p>Enter valid JSON in the editor to see the live preview.</p>
        </div>
      ) : previewMode === "graph" ? (
        <div className={`flex-1 flex overflow-hidden ${isStale ? "opacity-60 transition-opacity" : ""}`}>
          <JsonGraphVisualizer data={displayData} />
        </div>
      ) : (
        <div
          role="region"
          aria-label="JSON tree preview"
          className={`flex-1 overflow-y-auto p-4 ${isStale ? "opacity-60 transition-opacity" : ""}`}
        >
          <JsonTreeNode
            value={displayData}
            depth={0}
            expandAllSignal={expandAllSignal}
            isLast={true}
          />
        </div>
      )}
    </div>
  );
};
