import React, { forwardRef, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  Grid,
  Image as ImageIcon,
  Maximize2,
  Moon,
  Sun,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import { parseAndSanitizeSvg, SvgMetadata } from "./svgUtils";
import { Tooltip } from "@/components/common/Tooltip";

export interface SvgPreviewProps {
  rawContent: string;
  onScroll?: React.UIEventHandler<HTMLDivElement>;
}

type CanvasBackground = "checkerboard" | "light" | "dark";
type ZoomMode = "fit" | "custom";

const MIN_ZOOM = 25;
const MAX_ZOOM = 400;
const ZOOM_STEP = 25;

function getCanvasBackgroundStyle(bg: CanvasBackground): React.CSSProperties {
  if (bg === "light") {
    return { backgroundColor: "#ffffff" };
  }
  if (bg === "dark") {
    return { backgroundColor: "#18181b" };
  }
  return {
    backgroundColor: "#e5e7eb",
    backgroundImage:
      "linear-gradient(45deg, rgba(0, 0, 0, 0.08) 25%, transparent 25%), " +
      "linear-gradient(-45deg, rgba(0, 0, 0, 0.08) 25%, transparent 25%), " +
      "linear-gradient(45deg, transparent 75%, rgba(0, 0, 0, 0.08) 75%), " +
      "linear-gradient(-45deg, transparent 75%, rgba(0, 0, 0, 0.08) 75%)",
    backgroundSize: "16px 16px",
    backgroundPosition: "0 0, 0 8px, 8px -8px, -8px 0",
  };
}

export const SvgPreview = forwardRef<HTMLDivElement, SvgPreviewProps>(function SvgPreview(
  { rawContent, onScroll },
  ref
) {
  const [canvasBg, setCanvasBg] = useState<CanvasBackground>("checkerboard");
  const [zoomMode, setZoomMode] = useState<ZoomMode>("fit");
  const [zoomPercent, setZoomPercent] = useState<number>(100);
  const [blobUrl, setBlobUrl] = useState<string | null>(null);

  const lastValidRef = useRef<{ sanitizedSvg: string; metadata: SvgMetadata } | null>(null);

  const parsed = useMemo(() => parseAndSanitizeSvg(rawContent), [rawContent]);

  if (parsed.ok) {
    lastValidRef.current = {
      sanitizedSvg: parsed.sanitizedSvg,
      metadata: parsed.metadata,
    };
  }

  const displaySvg = parsed.ok ? parsed.sanitizedSvg : lastValidRef.current?.sanitizedSvg ?? null;
  const displayMeta = parsed.ok ? parsed.metadata : lastValidRef.current?.metadata ?? null;
  const isStale = !parsed.ok && lastValidRef.current !== null;

  // Create and revoke Blob URL for isolated <img> rendering
  useEffect(() => {
    if (!displaySvg) {
      setBlobUrl(null);
      return;
    }

    const blob = new Blob([displaySvg], { type: "image/svg+xml" });
    const url = URL.createObjectURL(blob);
    setBlobUrl(url);

    return () => {
      URL.revokeObjectURL(url);
    };
  }, [displaySvg]);

  const handleZoomIn = () => {
    setZoomMode("custom");
    setZoomPercent((prev) => Math.min(MAX_ZOOM, prev + ZOOM_STEP));
  };

  const handleZoomOut = () => {
    setZoomMode("custom");
    setZoomPercent((prev) => Math.max(MIN_ZOOM, prev - ZOOM_STEP));
  };

  const handleWheel: React.WheelEventHandler<HTMLDivElement> = (e) => {
    if (!e.ctrlKey && !e.metaKey) return;
    e.preventDefault();
    setZoomMode("custom");
    setZoomPercent((prev) => {
      const delta = e.deltaY < 0 ? ZOOM_STEP : -ZOOM_STEP;
      return Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, prev + delta));
    });
  };

  const dimensionLabel = useMemo(() => {
    if (!displayMeta) return null;
    if (displayMeta.viewBox) return `viewBox: ${displayMeta.viewBox}`;
    if (displayMeta.width || displayMeta.height) {
      return `${displayMeta.width ?? "auto"} × ${displayMeta.height ?? "auto"}`;
    }
    return "No dimensions";
  }, [displayMeta]);

  return (
    <div className="flex-1 flex flex-col h-full w-full overflow-hidden bg-[var(--fluent-bg-window)] text-[var(--fluent-text-primary)]">
      {/* Top Toolbar */}
      <div className="h-[34px] flex items-center justify-between px-3 border-b border-[var(--fluent-border-divider)] bg-[var(--fluent-bg-mica)] text-[11px] select-none flex-shrink-0 gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <ImageIcon className="w-3.5 h-3.5 text-[var(--fluent-accent)] flex-shrink-0" />
          <span className="font-medium text-[var(--fluent-text-primary)] truncate">SVG Preview</span>
          <span
            className={`px-1.5 py-0.5 rounded-[var(--fluent-radius-xs)] text-[10px] font-medium flex-shrink-0 ${
              parsed.ok
                ? "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400"
                : "bg-rose-500/10 text-rose-600 dark:text-rose-400"
            }`}
          >
            {parsed.ok ? "Valid SVG" : "XML Error"}
          </span>

          {displayMeta && (
            <div className="hidden md:flex items-center gap-1.5 text-[10.5px] font-mono text-[var(--fluent-text-secondary)] truncate">
              <span>{dimensionLabel}</span>
              <span>·</span>
              <span>{displayMeta.elementCount} elements</span>
            </div>
          )}
        </div>

        {/* Zoom + Background Switcher */}
        <div className="flex items-center gap-1.5 flex-shrink-0">
          <div className="flex items-center bg-[var(--fluent-bg-subtle-hover)] border border-[var(--fluent-border-subtle)] rounded-[var(--fluent-radius-sm)] p-0.5 gap-0.5">
            <Tooltip content="Zoom out" position="bottom">
              <button
                type="button"
                onClick={handleZoomOut}
                aria-label="Zoom out"
                className="p-1 rounded-[var(--fluent-radius-xs)] hover:bg-[var(--fluent-bg-card)] text-[var(--fluent-text-secondary)] hover:text-[var(--fluent-text-primary)] transition-colors"
              >
                <ZoomOut className="w-3 h-3" />
              </button>
            </Tooltip>
            <span
              className="px-1.5 font-mono text-[10.5px] text-[var(--fluent-text-primary)] min-w-[42px] text-center"
              aria-label="Zoom level"
            >
              {zoomMode === "fit" ? "Fit" : `${zoomPercent}%`}
            </span>
            <Tooltip content="Zoom in" position="bottom">
              <button
                type="button"
                onClick={handleZoomIn}
                aria-label="Zoom in"
                className="p-1 rounded-[var(--fluent-radius-xs)] hover:bg-[var(--fluent-bg-card)] text-[var(--fluent-text-secondary)] hover:text-[var(--fluent-text-primary)] transition-colors"
              >
                <ZoomIn className="w-3 h-3" />
              </button>
            </Tooltip>
            <button
              type="button"
              onClick={() => {
                setZoomMode("custom");
                setZoomPercent(100);
              }}
              aria-label="Reset zoom to 100%"
              className={`px-1.5 py-0.5 rounded-[var(--fluent-radius-xs)] text-[10.5px] font-medium transition-colors ${
                zoomMode === "custom" && zoomPercent === 100
                  ? "bg-[var(--fluent-bg-card)] text-[var(--fluent-text-primary)] shadow-2xs"
                  : "text-[var(--fluent-text-secondary)] hover:text-[var(--fluent-text-primary)]"
              }`}
            >
              100%
            </button>
            <button
              type="button"
              onClick={() => setZoomMode("fit")}
              aria-label="Fit SVG to canvas"
              className={`inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-[var(--fluent-radius-xs)] text-[10.5px] font-medium transition-colors ${
                zoomMode === "fit"
                  ? "bg-[var(--fluent-bg-card)] text-[var(--fluent-text-primary)] shadow-2xs"
                  : "text-[var(--fluent-text-secondary)] hover:text-[var(--fluent-text-primary)]"
              }`}
            >
              <Maximize2 className="w-2.5 h-2.5" />
              <span>Fit</span>
            </button>
          </div>

          {/* Canvas Background Switcher */}
          <div className="flex items-center bg-[var(--fluent-bg-subtle-hover)] border border-[var(--fluent-border-subtle)] rounded-[var(--fluent-radius-sm)] p-0.5 gap-0.5">
            <Tooltip content="Checkerboard background" position="bottom">
              <button
                type="button"
                onClick={() => setCanvasBg("checkerboard")}
                aria-label="Checkerboard background"
                aria-pressed={canvasBg === "checkerboard"}
                className={`p-1 rounded-[var(--fluent-radius-xs)] transition-colors ${
                  canvasBg === "checkerboard"
                    ? "bg-[var(--fluent-bg-card)] text-[var(--fluent-text-primary)] shadow-2xs"
                    : "text-[var(--fluent-text-secondary)] hover:text-[var(--fluent-text-primary)]"
                }`}
              >
                <Grid className="w-3 h-3" />
              </button>
            </Tooltip>
            <Tooltip content="Light background" position="bottom">
              <button
                type="button"
                onClick={() => setCanvasBg("light")}
                aria-label="Light background"
                aria-pressed={canvasBg === "light"}
                className={`p-1 rounded-[var(--fluent-radius-xs)] transition-colors ${
                  canvasBg === "light"
                    ? "bg-[var(--fluent-bg-card)] text-[var(--fluent-text-primary)] shadow-2xs"
                    : "text-[var(--fluent-text-secondary)] hover:text-[var(--fluent-text-primary)]"
                }`}
              >
                <Sun className="w-3 h-3" />
              </button>
            </Tooltip>
            <Tooltip content="Dark background" position="bottom">
              <button
                type="button"
                onClick={() => setCanvasBg("dark")}
                aria-label="Dark background"
                aria-pressed={canvasBg === "dark"}
                className={`p-1 rounded-[var(--fluent-radius-xs)] transition-colors ${
                  canvasBg === "dark"
                    ? "bg-[var(--fluent-bg-card)] text-[var(--fluent-text-primary)] shadow-2xs"
                    : "text-[var(--fluent-text-secondary)] hover:text-[var(--fluent-text-primary)]"
                }`}
              >
                <Moon className="w-3 h-3" />
              </button>
            </Tooltip>
          </div>
        </div>
      </div>

      {/* Non-blocking XML Error Banner */}
      {!parsed.ok && (
        <div
          role="alert"
          className="px-3 py-2 bg-rose-500/10 border-b border-rose-500/30 flex items-center gap-2 text-[11.5px] text-rose-600 dark:text-rose-400 flex-shrink-0"
        >
          <AlertTriangle className="w-3.5 h-3.5 flex-shrink-0" />
          <span className="font-semibold flex-shrink-0">Invalid SVG XML:</span>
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

      {/* Isolated SVG Canvas */}
      <div
        ref={ref}
        onScroll={onScroll}
        onWheel={handleWheel}
        role="region"
        aria-label="SVG canvas preview"
        style={getCanvasBackgroundStyle(canvasBg)}
        className="flex-1 overflow-auto flex items-center justify-center p-6"
      >
        {!blobUrl ? (
          <p className="text-[12px] text-[var(--fluent-text-secondary)] bg-[var(--fluent-bg-card)] px-3 py-2 rounded-[var(--fluent-radius-md)] border border-[var(--fluent-border-subtle)]">
            Enter valid SVG markup in the editor to see the live preview.
          </p>
        ) : (
          <img
            src={blobUrl}
            alt="SVG Preview"
            style={
              zoomMode === "fit"
                ? { maxWidth: "100%", maxHeight: "100%", objectFit: "contain" }
                : { transform: `scale(${zoomPercent / 100})`, transformOrigin: "center center" }
            }
            className={`select-none transition-opacity ${isStale ? "opacity-60" : "opacity-100"}`}
          />
        )}
      </div>
    </div>
  );
});
