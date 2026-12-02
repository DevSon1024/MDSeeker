import React, { useState, useMemo, useRef, useEffect, useCallback } from "react";
import {
  ZoomIn,
  ZoomOut,
  Maximize2,
  Crosshair,
  Search,
  ChevronUp,
  ChevronDown,
  X,
  Copy,
  Check,
  ChevronsDownUp,
  ChevronsUpDown,
} from "lucide-react";
import {
  buildJsonGraphLayout,
  JsonGraphNode,
  JsonGraphEdge,
  JsonStats,
} from "./jsonGraphLayout";
import { Tooltip } from "@/components/common/Tooltip";

interface JsonGraphVisualizerProps {
  data: unknown;
  onStatsChange?: (stats: JsonStats) => void;
  onSelectPath?: (path: string) => void;
}

const MIN_SCALE = 0.15;
const MAX_SCALE = 2.5;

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
    case "object":
    case "array":
      return "text-[var(--fluent-text-secondary)]";
    default:
      return "text-[var(--fluent-text-primary)]";
  }
}

export const JsonGraphVisualizer: React.FC<JsonGraphVisualizerProps> = ({
  data,
  onStatsChange,
  onSelectPath,
}) => {
  const viewportRef = useRef<HTMLDivElement>(null);
  const [transform, setTransform] = useState({ x: 40, y: 40, scale: 1 });
  const [isPanning, setIsPanning] = useState(false);
  const panStartRef = useRef<{ x: number; y: number; origX: number; origY: number } | null>(null);

  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [hoveredNodeId, setHoveredNodeId] = useState<string | null>(null);
  const [collapsedIds, setCollapsedIds] = useState<Set<string> | undefined>(undefined);

  // Node search state
  const [searchQuery, setSearchQuery] = useState("");
  const [activeMatchIdx, setActiveMatchIdx] = useState(0);
  const [copiedPath, setCopiedPath] = useState(false);

  const graph = useMemo(() => {
    return buildJsonGraphLayout(data, collapsedIds, true);
  }, [data, collapsedIds]);

  useEffect(() => {
    onStatsChange?.(graph.stats);
  }, [graph.stats, onStatsChange]);

  // Fit graph to viewport on initial load or data change
  const fitToScreen = useCallback(() => {
    const vp = viewportRef.current;
    if (!vp || graph.nodes.length === 0) return;

    const rect = vp.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;

    const padding = 64;
    const availW = Math.max(100, rect.width - padding * 2);
    const availH = Math.max(100, rect.height - padding * 2);
    const scaleX = availW / Math.max(1, graph.bounds.width);
    const scaleY = availH / Math.max(1, graph.bounds.height);
    const nextScale = Math.max(MIN_SCALE, Math.min(1, Math.min(scaleX, scaleY)));

    const scaledW = graph.bounds.width * nextScale;
    const scaledH = graph.bounds.height * nextScale;

    const nextX = (rect.width - scaledW) / 2 - graph.bounds.minX * nextScale;
    const nextY = (rect.height - scaledH) / 2 - graph.bounds.minY * nextScale;

    setTransform({ x: nextX, y: nextY, scale: nextScale });
  }, [graph]);

  useEffect(() => {
    // Reset selection/collapse when data reference changes
    setCollapsedIds(undefined);
    setSelectedNodeId(null);
    setSearchQuery("");
    const timer = setTimeout(() => {
      fitToScreen();
    }, 30);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data]);

  const centerOnNode = useCallback(
    (node: JsonGraphNode, targetScale?: number) => {
      const vp = viewportRef.current;
      if (!vp) return;
      const rect = vp.getBoundingClientRect();
      const s = targetScale ?? Math.max(transform.scale, 0.85);
      const nextX = rect.width / 2 - (node.x + node.width / 2) * s;
      const nextY = rect.height / 2 - (node.y + node.height / 2) * s;
      setTransform({ x: nextX, y: nextY, scale: s });
    },
    [transform.scale]
  );

  // Matching nodes for search
  const matchedNodeIds = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return [];
    return graph.nodes
      .filter((n) => n.searchText.includes(q) || n.path.toLowerCase().includes(q))
      .map((n) => n.id);
  }, [graph.nodes, searchQuery]);

  const matchedSet = useMemo(() => new Set(matchedNodeIds), [matchedNodeIds]);

  useEffect(() => {
    if (matchedNodeIds.length > 0) {
      setActiveMatchIdx(0);
      const node = graph.nodeMap.get(matchedNodeIds[0]);
      if (node) {
        centerOnNode(node);
      }
    } else {
      setActiveMatchIdx(0);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchQuery]);

  const handleNextMatch = () => {
    if (matchedNodeIds.length === 0) return;
    const nextIdx = (activeMatchIdx + 1) % matchedNodeIds.length;
    setActiveMatchIdx(nextIdx);
    const node = graph.nodeMap.get(matchedNodeIds[nextIdx]);
    if (node) centerOnNode(node);
  };

  const handlePrevMatch = () => {
    if (matchedNodeIds.length === 0) return;
    const prevIdx = (activeMatchIdx - 1 + matchedNodeIds.length) % matchedNodeIds.length;
    setActiveMatchIdx(prevIdx);
    const node = graph.nodeMap.get(matchedNodeIds[prevIdx]);
    if (node) centerOnNode(node);
  };

  // Mouse wheel zoom around cursor
  const handleWheel = useCallback((e: React.WheelEvent<HTMLDivElement>) => {
    e.preventDefault();
    const vp = viewportRef.current;
    if (!vp) return;

    const rect = vp.getBoundingClientRect();
    const cursorX = e.clientX - rect.left;
    const cursorY = e.clientY - rect.top;

    const zoomFactor = e.deltaY < 0 ? 1.12 : 0.89;

    setTransform((prev) => {
      const nextScale = Math.max(MIN_SCALE, Math.min(MAX_SCALE, prev.scale * zoomFactor));
      const scaleRatio = nextScale / prev.scale;
      const nextX = cursorX - (cursorX - prev.x) * scaleRatio;
      const nextY = cursorY - (cursorY - prev.y) * scaleRatio;
      return { x: nextX, y: nextY, scale: nextScale };
    });
  }, []);

  // Pointer panning
  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    // Ignore clicks originating from node cards or floating controls
    if ((e.target as HTMLElement).closest("[data-json-interactive='true']")) {
      return;
    }
    e.currentTarget.setPointerCapture(e.pointerId);
    setIsPanning(true);
    panStartRef.current = {
      x: e.clientX,
      y: e.clientY,
      origX: transform.x,
      origY: transform.y,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isPanning || !panStartRef.current) return;
    const dx = e.clientX - panStartRef.current.x;
    const dy = e.clientY - panStartRef.current.y;
    const nextX = panStartRef.current.origX + dx;
    const nextY = panStartRef.current.origY + dy;
    setTransform((prev) => ({
      ...prev,
      x: nextX,
      y: nextY,
    }));
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isPanning) return;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // Ignore
    }
    setIsPanning(false);
    panStartRef.current = null;
  };

  const zoomBy = (factor: number) => {
    const vp = viewportRef.current;
    if (!vp) return;
    const rect = vp.getBoundingClientRect();
    const cx = rect.width / 2;
    const cy = rect.height / 2;
    setTransform((prev) => {
      const nextScale = Math.max(MIN_SCALE, Math.min(MAX_SCALE, prev.scale * factor));
      const ratio = nextScale / prev.scale;
      return {
        x: cx - (cx - prev.x) * ratio,
        y: cy - (cy - prev.y) * ratio,
        scale: nextScale,
      };
    });
  };

  const toggleCollapseNode = (nodeId: string, e: React.MouseEvent) => {
    e.stopPropagation();
    setCollapsedIds((prev) => {
      const base = new Set(prev ?? []);
      if (base.has(nodeId)) {
        base.delete(nodeId);
      } else {
        base.add(nodeId);
      }
      return base;
    });
  };

  const expandAll = () => {
    setCollapsedIds(new Set());
  };

  const collapseToDepthOne = () => {
    const toCollapse = new Set<string>();
    for (const n of graph.nodes) {
      if (n.depth >= 1 && n.childCount > 0) {
        toCollapse.add(n.id);
      }
    }
    setCollapsedIds(toCollapse);
  };

  const selectedNode = selectedNodeId ? graph.nodeMap.get(selectedNodeId) : null;
  const activeFocusId = hoveredNodeId || selectedNodeId;

  const handleCopyPath = async () => {
    if (!selectedNode) return;
    try {
      await navigator.clipboard.writeText(selectedNode.path);
      setCopiedPath(true);
      setTimeout(() => setCopiedPath(false), 1800);
    } catch {
      // Ignore clipboard failure
    }
  };

  return (
    <div className="relative flex-1 h-full w-full overflow-hidden bg-[var(--fluent-bg-window)] select-none">
      {/* Subtle Dot-Grid Canvas */}
      <div
        ref={viewportRef}
        onWheel={handleWheel}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        role="region"
        aria-label="JSON visual graph canvas"
        style={{
          backgroundImage:
            "radial-gradient(circle, var(--fluent-border-card) 1px, transparent 1px)",
          backgroundSize: `${Math.max(14, 22 * transform.scale)}px ${Math.max(
            14,
            22 * transform.scale
          )}px`,
          backgroundPosition: `${transform.x}px ${transform.y}px`,
        }}
        className={`w-full h-full overflow-hidden relative ${
          isPanning ? "cursor-grabbing" : "cursor-grab"
        }`}
      >
        {/* Transformed Graph Layer */}
        <div
          style={{
            transform: `translate3d(${transform.x}px, ${transform.y}px, 0) scale(${transform.scale})`,
            transformOrigin: "0 0",
          }}
          className="absolute top-0 left-0 will-change-transform"
        >
          {/* SVG Edges Layer */}
          <svg
            width={Math.max(1000, graph.bounds.maxX + 200)}
            height={Math.max(800, graph.bounds.maxY + 200)}
            className="absolute top-0 left-0 pointer-events-none overflow-visible"
          >
            {graph.edges.map((edge: JsonGraphEdge) => {
              const isHighlighted =
                activeFocusId === edge.sourceId || activeFocusId === edge.targetId;
              const dx = edge.targetX - edge.sourceX;
              const cpOffset = Math.max(36, dx * 0.5);
              const d = `M ${edge.sourceX} ${edge.sourceY} C ${edge.sourceX + cpOffset} ${edge.sourceY}, ${
                edge.targetX - cpOffset
              } ${edge.targetY}, ${edge.targetX} ${edge.targetY}`;

              const midX = (edge.sourceX + edge.targetX) / 2;
              const midY = (edge.sourceY + edge.targetY) / 2;

              return (
                <g key={edge.id}>
                  <path
                    d={d}
                    fill="none"
                    stroke={
                      isHighlighted
                        ? "var(--fluent-accent)"
                        : "var(--fluent-border-card)"
                    }
                    strokeWidth={isHighlighted ? 2.2 : 1.5}
                    strokeOpacity={isHighlighted ? 0.95 : 0.85}
                  />
                  {/* Target arrow dot */}
                  <circle
                    cx={edge.targetX}
                    cy={edge.targetY}
                    r={isHighlighted ? 3.5 : 2.5}
                    fill={
                      isHighlighted
                        ? "var(--fluent-accent)"
                        : "var(--fluent-text-tertiary)"
                    }
                  />
                  {/* Edge label */}
                  {edge.label && (
                    <g transform={`translate(${midX}, ${midY})`}>
                      <rect
                        x={-Math.min(54, edge.label.length * 3.8 + 8)}
                        y={-9}
                        width={Math.min(108, edge.label.length * 7.6 + 16)}
                        height={18}
                        rx={4}
                        fill="var(--fluent-bg-card)"
                        stroke={
                          isHighlighted
                            ? "var(--fluent-accent)"
                            : "var(--fluent-border-subtle)"
                        }
                        strokeWidth={1}
                      />
                      <text
                        textAnchor="middle"
                        dominantBaseline="central"
                        fontSize={10.5}
                        fontFamily="ui-monospace, SFMono-Regular, Menlo, Consolas, monospace"
                        fill={
                          isHighlighted
                            ? "var(--fluent-accent)"
                            : "var(--fluent-text-secondary)"
                        }
                      >
                        {edge.label.length > 14
                          ? `${edge.label.slice(0, 12)}..`
                          : edge.label}
                      </text>
                    </g>
                  )}
                </g>
              );
            })}
          </svg>

          {/* HTML Node Cards Layer */}
          {graph.nodes.map((node) => {
            const isSelected = selectedNodeId === node.id;
            const isMatched = matchedSet.has(node.id);
            const isActiveMatch =
              matchedNodeIds.length > 0 && matchedNodeIds[activeMatchIdx] === node.id;
            const hasChildren =
              node.childCount > 0 ||
              node.isCollapsed ||
              node.rows.some((r) => r.valueType === "object" || r.valueType === "array");

            return (
              <div
                key={node.id}
                data-json-interactive="true"
                onClick={(e) => {
                  e.stopPropagation();
                  setSelectedNodeId(node.id);
                  onSelectPath?.(node.path);
                }}
                onMouseEnter={() => setHoveredNodeId(node.id)}
                onMouseLeave={() => setHoveredNodeId(null)}
                style={{
                  left: node.x,
                  top: node.y,
                  width: node.width,
                  height: node.height,
                }}
                className={`absolute rounded-[var(--fluent-radius-md)] bg-[var(--fluent-bg-card)] border transition-shadow cursor-pointer font-mono text-[11.5px] leading-[24px] py-[8px] shadow-xs ${
                  isActiveMatch
                    ? "border-amber-500 ring-2 ring-amber-400/60 shadow-md z-20"
                    : isSelected
                    ? "border-[var(--fluent-accent)] ring-2 ring-[var(--fluent-accent)]/30 shadow-md z-20"
                    : isMatched
                    ? "border-amber-400/80 ring-1 ring-amber-400/40 z-10"
                    : "border-[var(--fluent-border-card)] hover:border-[var(--fluent-accent)]/60"
                }`}
              >
                {node.rows.map((row, idx) => (
                  <div
                    key={`${row.key}-${idx}`}
                    className="flex items-center gap-1.5 px-3 h-[24px] truncate"
                  >
                    <span className="text-violet-600 dark:text-violet-400 font-medium flex-shrink-0">
                      {row.key}:
                    </span>
                    {row.colorSwatch && (
                      <span
                        className="inline-block w-2.5 h-2.5 rounded-xs border border-black/20 dark:border-white/25 flex-shrink-0"
                        style={{ backgroundColor: row.colorSwatch }}
                      />
                    )}
                    <span
                      className={`truncate ${getValueColorClass(row.valueType)}`}
                      title={`${row.key}: ${row.displayValue}`}
                    >
                      {row.displayValue}
                    </span>
                  </div>
                ))}

                {/* Collapse/Expand Subtree Handle */}
                {hasChildren && node.depth > 0 && (
                  <button
                    type="button"
                    data-json-interactive="true"
                    onClick={(e) => toggleCollapseNode(node.id, e)}
                    title={node.isCollapsed ? "Expand branch" : "Collapse branch"}
                    className="absolute -right-2.5 top-1/2 -translate-y-1/2 w-5 h-5 rounded-full bg-[var(--fluent-bg-card)] border border-[var(--fluent-border-card)] text-[var(--fluent-text-secondary)] hover:text-[var(--fluent-accent)] hover:border-[var(--fluent-accent)] flex items-center justify-center text-[10px] font-bold shadow-xs transition-colors"
                  >
                    {node.isCollapsed ? "+" : "−"}
                  </button>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* Top-Right Selected Node Path Inspector */}
      {selectedNode && (
        <div
          data-json-interactive="true"
          className="absolute top-3 right-4 z-30 flex items-center gap-2 px-3 py-1.5 rounded-[var(--fluent-radius-md)] bg-[var(--fluent-bg-card)] border border-[var(--fluent-border-card)] shadow-[var(--fluent-shadow-flyout)] backdrop-blur-md max-w-[360px]"
        >
          <span className="text-[11px] font-mono text-[var(--fluent-text-secondary)] truncate">
            {selectedNode.path}
          </span>
          <Tooltip content="Copy JSON path" position="bottom">
            <button
              type="button"
              onClick={handleCopyPath}
              aria-label="Copy JSON path"
              className="p-1 rounded-[var(--fluent-radius-xs)] text-[var(--fluent-text-secondary)] hover:text-[var(--fluent-text-primary)] hover:bg-[var(--fluent-bg-subtle-hover)] transition-colors"
            >
              {copiedPath ? (
                <Check className="w-3.5 h-3.5 text-emerald-500" />
              ) : (
                <Copy className="w-3.5 h-3.5" />
              )}
            </button>
          </Tooltip>
          <button
            type="button"
            onClick={() => setSelectedNodeId(null)}
            aria-label="Clear selection"
            className="p-0.5 rounded-[var(--fluent-radius-xs)] text-[var(--fluent-text-tertiary)] hover:text-[var(--fluent-text-primary)]"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Auto-collapsed notice pill */}
      {graph.stats.autoCollapsed && (
        <div
          data-json-interactive="true"
          className="absolute top-3 left-4 z-30 flex items-center gap-2 px-3 py-1.5 rounded-[var(--fluent-radius-md)] bg-[var(--fluent-bg-card)] border border-[var(--fluent-border-card)] shadow-sm text-[11px] text-[var(--fluent-text-secondary)]"
        >
          <span>
            Large JSON ({graph.stats.totalNodes} nodes) — deep branches collapsed for smoothness
          </span>
          <button
            type="button"
            onClick={expandAll}
            className="text-[var(--fluent-accent)] font-medium hover:underline"
          >
            Expand All
          </button>
        </div>
      )}

      {/* Bottom Floating Toolbar: Zoom Controls + Search Node */}
      <div
        data-json-interactive="true"
        className="absolute bottom-4 left-4 right-4 z-30 flex flex-wrap items-center justify-between gap-2 pointer-events-none"
      >
        {/* Left: Zoom & Layout Controls */}
        <div className="flex items-center gap-1 px-1.5 py-1 rounded-[var(--fluent-radius-md)] bg-[var(--fluent-bg-card)] border border-[var(--fluent-border-card)] shadow-[var(--fluent-shadow-flyout)] backdrop-blur-md pointer-events-auto">
          <Tooltip content="Fit to screen" position="top">
            <button
              type="button"
              onClick={fitToScreen}
              aria-label="Fit to screen"
              className="p-1.5 rounded-[var(--fluent-radius-sm)] text-[var(--fluent-text-secondary)] hover:text-[var(--fluent-text-primary)] hover:bg-[var(--fluent-bg-subtle-hover)] transition-colors"
            >
              <Maximize2 className="w-3.5 h-3.5" />
            </button>
          </Tooltip>

          <Tooltip content="Center root node" position="top">
            <button
              type="button"
              onClick={() => {
                if (graph.nodes[0]) centerOnNode(graph.nodes[0], 1);
              }}
              aria-label="Center root node"
              className="p-1.5 rounded-[var(--fluent-radius-sm)] text-[var(--fluent-text-secondary)] hover:text-[var(--fluent-text-primary)] hover:bg-[var(--fluent-bg-subtle-hover)] transition-colors"
            >
              <Crosshair className="w-3.5 h-3.5" />
            </button>
          </Tooltip>

          <div className="h-3.5 w-[1px] bg-[var(--fluent-border-divider)] mx-0.5" />

          <Tooltip content="Zoom out" position="top">
            <button
              type="button"
              onClick={() => zoomBy(0.85)}
              aria-label="Zoom out"
              className="p-1.5 rounded-[var(--fluent-radius-sm)] text-[var(--fluent-text-secondary)] hover:text-[var(--fluent-text-primary)] hover:bg-[var(--fluent-bg-subtle-hover)] transition-colors"
            >
              <ZoomOut className="w-3.5 h-3.5" />
            </button>
          </Tooltip>

          <span className="text-[11px] font-mono text-[var(--fluent-text-secondary)] min-w-[38px] text-center">
            {Math.round(transform.scale * 100)}%
          </span>

          <Tooltip content="Zoom in" position="top">
            <button
              type="button"
              onClick={() => zoomBy(1.18)}
              aria-label="Zoom in"
              className="p-1.5 rounded-[var(--fluent-radius-sm)] text-[var(--fluent-text-secondary)] hover:text-[var(--fluent-text-primary)] hover:bg-[var(--fluent-bg-subtle-hover)] transition-colors"
            >
              <ZoomIn className="w-3.5 h-3.5" />
            </button>
          </Tooltip>

          <div className="h-3.5 w-[1px] bg-[var(--fluent-border-divider)] mx-0.5" />

          <Tooltip content="Expand all nodes" position="top">
            <button
              type="button"
              onClick={expandAll}
              aria-label="Expand all nodes"
              className="p-1.5 rounded-[var(--fluent-radius-sm)] text-[var(--fluent-text-secondary)] hover:text-[var(--fluent-text-primary)] hover:bg-[var(--fluent-bg-subtle-hover)] transition-colors"
            >
              <ChevronsUpDown className="w-3.5 h-3.5" />
            </button>
          </Tooltip>

          <Tooltip content="Collapse branches" position="top">
            <button
              type="button"
              onClick={collapseToDepthOne}
              aria-label="Collapse branches"
              className="p-1.5 rounded-[var(--fluent-radius-sm)] text-[var(--fluent-text-secondary)] hover:text-[var(--fluent-text-primary)] hover:bg-[var(--fluent-bg-subtle-hover)] transition-colors"
            >
              <ChevronsDownUp className="w-3.5 h-3.5" />
            </button>
          </Tooltip>
        </div>

        {/* Center/Right: Search Node Bar */}
        <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-[var(--fluent-radius-md)] bg-[var(--fluent-bg-card)] border border-[var(--fluent-border-card)] shadow-[var(--fluent-shadow-flyout)] backdrop-blur-md pointer-events-auto">
          <Search className="w-3.5 h-3.5 text-[var(--fluent-text-tertiary)] flex-shrink-0" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                if (e.shiftKey) handlePrevMatch();
                else handleNextMatch();
              } else if (e.key === "Escape") {
                setSearchQuery("");
              }
            }}
            placeholder="Search Node..."
            aria-label="Search JSON node"
            className="w-36 sm:w-44 bg-transparent text-[12px] text-[var(--fluent-text-primary)] placeholder-[var(--fluent-text-placeholder)] outline-none border-none py-0.5"
          />

          {searchQuery.trim() && (
            <>
              <span className="text-[11px] font-mono text-[var(--fluent-text-secondary)] min-w-[32px] text-center">
                {matchedNodeIds.length > 0
                  ? `${activeMatchIdx + 1}/${matchedNodeIds.length}`
                  : "0/0"}
              </span>
              <button
                type="button"
                onClick={handlePrevMatch}
                disabled={matchedNodeIds.length === 0}
                aria-label="Previous node match"
                className="p-1 rounded-[var(--fluent-radius-xs)] text-[var(--fluent-text-secondary)] hover:bg-[var(--fluent-bg-subtle-hover)] disabled:opacity-30"
              >
                <ChevronUp className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={handleNextMatch}
                disabled={matchedNodeIds.length === 0}
                aria-label="Next node match"
                className="p-1 rounded-[var(--fluent-radius-xs)] text-[var(--fluent-text-secondary)] hover:bg-[var(--fluent-bg-subtle-hover)] disabled:opacity-30"
              >
                <ChevronDown className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setSearchQuery("")}
                aria-label="Clear node search"
                className="p-1 rounded-[var(--fluent-radius-xs)] text-[var(--fluent-text-secondary)] hover:bg-[var(--fluent-bg-subtle-hover)]"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
