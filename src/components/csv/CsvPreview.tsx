import React, { forwardRef, useMemo, useState } from "react";
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  Search,
  Table as TableIcon,
  X,
} from "lucide-react";
import { parseCsvSafe } from "./csvParser";

export interface CsvPreviewProps {
  rawContent: string;
  onScroll?: React.UIEventHandler<HTMLDivElement>;
}

type SortDirection = "asc" | "desc";

interface SortState {
  columnIndex: number;
  direction: SortDirection;
}

function compareCells(a: string, b: string): number {
  const trimmedA = a.trim();
  const trimmedB = b.trim();
  if (trimmedA === "" && trimmedB === "") return 0;
  if (trimmedA === "") return 1;
  if (trimmedB === "") return -1;

  const numA = Number(trimmedA);
  const numB = Number(trimmedB);
  if (!Number.isNaN(numA) && !Number.isNaN(numB) && Number.isFinite(numA) && Number.isFinite(numB)) {
    return numA - numB;
  }

  return trimmedA.localeCompare(trimmedB, undefined, { numeric: true, sensitivity: "base" });
}

export const CsvPreview = forwardRef<HTMLDivElement, CsvPreviewProps>(function CsvPreview(
  { rawContent, onScroll },
  ref
) {
  const [filterQuery, setFilterQuery] = useState("");
  const [sortState, setSortState] = useState<SortState | null>(null);

  const parsed = useMemo(() => parseCsvSafe(rawContent), [rawContent]);

  const filteredAndSortedRows = useMemo(() => {
    const normalizedQuery = filterQuery.trim().toLowerCase();
    const indexed = parsed.rows.map((cells, idx) => ({
      originalRowNumber: idx + 1,
      cells,
    }));

    const filtered = normalizedQuery
      ? indexed.filter((item) =>
          item.cells.some((cell) => cell.toLowerCase().includes(normalizedQuery))
        )
      : indexed;

    if (!sortState || sortState.columnIndex >= parsed.columnCount) {
      return filtered;
    }

    const { columnIndex, direction } = sortState;
    return [...filtered].sort((a, b) => {
      const cmp = compareCells(a.cells[columnIndex] ?? "", b.cells[columnIndex] ?? "");
      return direction === "asc" ? cmp : -cmp;
    });
  }, [parsed.rows, parsed.columnCount, filterQuery, sortState]);

  const handleHeaderClick = (colIndex: number) => {
    setSortState((prev) => {
      if (!prev || prev.columnIndex !== colIndex) {
        return { columnIndex: colIndex, direction: "asc" };
      }
      if (prev.direction === "asc") {
        return { columnIndex: colIndex, direction: "desc" };
      }
      return null;
    });
  };

  return (
    <div className="flex-1 flex flex-col h-full w-full overflow-hidden bg-[var(--fluent-bg-window)] text-[var(--fluent-text-primary)]">
      {/* Compact Top Bar */}
      <div className="h-[34px] flex items-center justify-between px-3 border-b border-[var(--fluent-border-divider)] bg-[var(--fluent-bg-mica)] text-[11px] select-none flex-shrink-0 gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <TableIcon className="w-3.5 h-3.5 text-[var(--fluent-accent)] flex-shrink-0" />
          <span className="font-medium text-[var(--fluent-text-primary)] truncate">CSV Preview</span>
          <span className="px-1.5 py-0.5 rounded-[var(--fluent-radius-xs)] bg-[var(--fluent-bg-subtle-hover)] border border-[var(--fluent-border-subtle)] text-[10px] font-mono text-[var(--fluent-text-secondary)] flex-shrink-0">
            {parsed.rows.length} rows × {parsed.columnCount} cols
          </span>
        </div>

        {/* Filter Rows Search Input */}
        <div className="relative flex items-center max-w-[220px] w-full">
          <Search className="w-3 h-3 text-[var(--fluent-text-tertiary)] absolute left-2 pointer-events-none" />
          <input
            type="text"
            value={filterQuery}
            onChange={(e) => setFilterQuery(e.target.value)}
            placeholder="Filter rows..."
            aria-label="Filter rows"
            className="w-full h-[24px] pl-6 pr-6 rounded-[var(--fluent-radius-sm)] bg-[var(--fluent-bg-card)] border border-[var(--fluent-border-subtle)] focus:border-[var(--fluent-focus-border)] text-[11px] text-[var(--fluent-text-primary)] placeholder:text-[var(--fluent-text-tertiary)] outline-none transition-colors"
          />
          {filterQuery && (
            <button
              type="button"
              onClick={() => setFilterQuery("")}
              aria-label="Clear row filter"
              className="absolute right-1.5 p-0.5 rounded text-[var(--fluent-text-tertiary)] hover:text-[var(--fluent-text-primary)]"
            >
              <X className="w-3 h-3" />
            </button>
          )}
        </div>
      </div>

      {/* Non-blocking Warning Banner */}
      {parsed.warning && (
        <div
          role="alert"
          className="px-3 py-1.5 bg-amber-500/10 border-b border-amber-500/30 flex items-center gap-2 text-[11.5px] text-amber-700 dark:text-amber-300 flex-shrink-0"
        >
          <AlertTriangle className="w-3.5 h-3.5 flex-shrink-0" />
          <span className="truncate" title={parsed.warning}>
            {parsed.warning}
          </span>
        </div>
      )}

      {/* Scrollable Table Body */}
      {parsed.headers.length === 0 ? (
        <div
          ref={ref}
          onScroll={onScroll}
          role="region"
          aria-label="CSV table preview"
          className="flex-1 flex flex-col items-center justify-center p-6 text-center text-[12px] text-[var(--fluent-text-secondary)] overflow-auto"
        >
          <p>Enter CSV data in the editor to see the live table preview.</p>
        </div>
      ) : (
        <div
          ref={ref}
          onScroll={onScroll}
          role="region"
          aria-label="CSV table preview"
          className="flex-1 overflow-auto"
        >
          <table className="w-full border-collapse text-left text-[12.5px] font-mono">
            <thead className="sticky top-0 z-10 bg-[var(--fluent-bg-mica)] shadow-[0_1px_0_var(--fluent-border-divider)]">
              <tr>
                <th
                  scope="col"
                  className="w-12 px-2.5 py-2 text-right text-[11px] font-medium text-[var(--fluent-text-tertiary)] border-r border-[var(--fluent-border-subtle)] select-none"
                >
                  #
                </th>
                {parsed.headers.map((header, colIdx) => {
                  const isSorted = sortState?.columnIndex === colIdx;
                  const ariaSort = isSorted
                    ? sortState.direction === "asc"
                      ? "ascending"
                      : "descending"
                    : "none";

                  return (
                    <th
                      key={`${header}-${colIdx}`}
                      scope="col"
                      aria-sort={ariaSort}
                      className="p-0 border-r border-[var(--fluent-border-subtle)] last:border-r-0 select-none"
                    >
                      <button
                        type="button"
                        onClick={() => handleHeaderClick(colIdx)}
                        className="w-full flex items-center justify-between gap-2 px-3 py-2 text-left font-sans text-[12px] font-semibold text-[var(--fluent-text-primary)] hover:bg-[var(--fluent-bg-subtle-hover)] transition-colors whitespace-nowrap"
                      >
                        <span className="truncate">{header || `Column ${colIdx + 1}`}</span>
                        {isSorted ? (
                          sortState.direction === "asc" ? (
                            <ArrowUp className="w-3.5 h-3.5 text-[var(--fluent-accent)] flex-shrink-0" />
                          ) : (
                            <ArrowDown className="w-3.5 h-3.5 text-[var(--fluent-accent)] flex-shrink-0" />
                          )
                        ) : (
                          <ArrowUpDown className="w-3 h-3 text-[var(--fluent-text-tertiary)] opacity-60 flex-shrink-0" />
                        )}
                      </button>
                    </th>
                  );
                })}
              </tr>
            </thead>
            <tbody>
              {filteredAndSortedRows.length === 0 ? (
                <tr>
                  <td
                    colSpan={parsed.columnCount + 1}
                    className="px-4 py-8 text-center font-sans text-[12px] text-[var(--fluent-text-secondary)]"
                  >
                    No rows match "{filterQuery}".
                  </td>
                </tr>
              ) : (
                filteredAndSortedRows.map((row) => (
                  <tr
                    key={row.originalRowNumber}
                    className="border-b border-[var(--fluent-border-subtle)] even:bg-[var(--fluent-bg-subtle-hover)]/45 hover:bg-[var(--fluent-bg-subtle-hover)] transition-colors"
                  >
                    <td className="px-2.5 py-1.5 text-right text-[11px] text-[var(--fluent-text-tertiary)] border-r border-[var(--fluent-border-subtle)] select-none">
                      {row.originalRowNumber}
                    </td>
                    {row.cells.map((cell, cellIdx) => (
                      <td
                        key={cellIdx}
                        className="px-3 py-1.5 text-[var(--fluent-text-primary)] border-r border-[var(--fluent-border-subtle)] last:border-r-0 whitespace-pre-wrap break-words max-w-[360px]"
                      >
                        {cell}
                      </td>
                    ))}
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
});
