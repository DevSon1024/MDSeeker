import { useState, useMemo, useEffect, useRef, useCallback } from "react";
import { ListTree, X, FileQuestion, Hash } from "lucide-react";
import { useUIStore } from "@/stores/uiStore";
import { useDocumentStore } from "@/stores/documentStore";
import { IconButton } from "@/components/common/IconButton";
import {
  extractOutline,
  OutlineHeading,
  OUTLINE_SCROLL_OFFSET,
  findScrollableReaderContainer,
  computeActiveHeadingId,
} from "./outlineUtils";
import { isCsvDocument } from "@/types/document";
import { parseCsvSafe } from "@/components/csv/csvParser";

export function OutlineSidebar() {
  const { isSidebarOpen, setSidebarOpen } = useUIStore();
  const { parsedDocument, document: activeDocument } = useDocumentStore();
  const [activeHeadingId, setActiveHeadingId] = useState<string | null>(null);
  const navRef = useRef<HTMLElement>(null);
  const isProgrammaticScrollRef = useRef(false);
  const clampedHeadingIdRef = useRef<string | null>(null);
  const programmaticTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const readerContainerRef = useRef<HTMLElement | null>(null);

  const headings = useMemo(() => {
    return extractOutline(parsedDocument);
  }, [parsedDocument]);

  const csvColumns = useMemo(() => {
    if (!isCsvDocument(activeDocument) || !activeDocument) return [];
    return parseCsvSafe(activeDocument.rawContent).headers;
  }, [activeDocument]);

  const releaseProgrammaticLock = useCallback(() => {
    if (programmaticTimerRef.current !== null) {
      clearTimeout(programmaticTimerRef.current);
      programmaticTimerRef.current = null;
    }
    isProgrammaticScrollRef.current = false;
  }, []);

  useEffect(() => {
    return () => {
      releaseProgrammaticLock();
    };
  }, [releaseProgrammaticLock]);

  // Track active heading during scroll with RAF throttling to eliminate layout thrashing
  useEffect(() => {
    if (headings.length === 0) {
      setActiveHeadingId(null);
      clampedHeadingIdRef.current = null;
      releaseProgrammaticLock();
      return;
    }

    let rafId: number | null = null;

    const isReaderScrollTarget = (target: EventTarget | null): boolean => {
      if (target === navRef.current) return false;
      if (target instanceof HTMLElement) {
        if (target.classList.contains("cm-scroller")) return false;
        const label = target.getAttribute("aria-label");
        if (label === "Split reading pane" || label === "Markdown document content") {
          readerContainerRef.current = target;
          return true;
        }
        return target === readerContainerRef.current;
      }
      return target === document || target === window;
    };

    const handleScroll = (event: Event) => {
      if (!isReaderScrollTarget(event.target)) return;
      if (isProgrammaticScrollRef.current || clampedHeadingIdRef.current !== null) return;
      if (rafId !== null) return;

      rafId = requestAnimationFrame(() => {
        rafId = null;
        if (isProgrammaticScrollRef.current || clampedHeadingIdRef.current !== null) return;

        let container = readerContainerRef.current;
        if (!container) {
          const firstHeadingEl = document.getElementById(headings[0].id);
          if (firstHeadingEl) {
            container = findScrollableReaderContainer(firstHeadingEl);
            readerContainerRef.current = container;
          }
        }

        const nextActiveId = computeActiveHeadingId(headings, container);
        if (nextActiveId !== null) {
          setActiveHeadingId(nextActiveId);
        }
      });
    };

    const handleScrollEnd = (event: Event) => {
      if (isProgrammaticScrollRef.current && isReaderScrollTarget(event.target)) {
        releaseProgrammaticLock();
      }
    };

    const handleManualUserScroll = (event: Event) => {
      if (navRef.current && event.target instanceof Node && navRef.current.contains(event.target)) {
        return;
      }
      if (event.type === "keydown") {
        const key = (event as KeyboardEvent).key;
        if (
          key !== "ArrowUp" &&
          key !== "ArrowDown" &&
          key !== "PageUp" &&
          key !== "PageDown" &&
          key !== "Home" &&
          key !== "End" &&
          key !== " "
        ) {
          return;
        }
      }
      clampedHeadingIdRef.current = null;
      if (isProgrammaticScrollRef.current) {
        releaseProgrammaticLock();
      }
    };

    window.addEventListener("scroll", handleScroll, true);
    window.addEventListener("scrollend", handleScrollEnd, true);
    window.addEventListener("wheel", handleManualUserScroll, { capture: true, passive: true });
    window.addEventListener("touchmove", handleManualUserScroll, { capture: true, passive: true });
    window.addEventListener("pointerdown", handleManualUserScroll, true);
    window.addEventListener("keydown", handleManualUserScroll, true);

    return () => {
      window.removeEventListener("scroll", handleScroll, true);
      window.removeEventListener("scrollend", handleScrollEnd, true);
      window.removeEventListener("wheel", handleManualUserScroll, true);
      window.removeEventListener("touchmove", handleManualUserScroll, true);
      window.removeEventListener("pointerdown", handleManualUserScroll, true);
      window.removeEventListener("keydown", handleManualUserScroll, true);
      if (rafId !== null) {
        cancelAnimationFrame(rafId);
      }
    };
  }, [headings, releaseProgrammaticLock]);

  const handleHeadingClick = (heading: OutlineHeading) => {
    setActiveHeadingId(heading.id);
    const el = document.getElementById(heading.id);
    if (!el) return;

    const container = findScrollableReaderContainer(el);
    readerContainerRef.current = container;

    releaseProgrammaticLock();
    isProgrammaticScrollRef.current = true;
    programmaticTimerRef.current = setTimeout(() => {
      releaseProgrammaticLock();
    }, 500);

    if (container) {
      const maxScroll = Math.max(0, container.scrollHeight - container.clientHeight);
      const rawTarget =
        el.getBoundingClientRect().top -
        container.getBoundingClientRect().top +
        container.scrollTop -
        OUTLINE_SCROLL_OFFSET;
      const targetScrollTop = Math.max(0, Math.min(rawTarget, maxScroll));
      const isClamped = rawTarget > maxScroll + 1;

      clampedHeadingIdRef.current = isClamped ? heading.id : null;

      if (Math.abs(container.scrollTop - targetScrollTop) < 1) {
        releaseProgrammaticLock();
        return;
      }

      if (typeof container.scrollTo === "function") {
        container.scrollTo({ top: targetScrollTop, behavior: "smooth" });
      } else {
        container.scrollTop = targetScrollTop;
        releaseProgrammaticLock();
      }
    } else {
      clampedHeadingIdRef.current = null;
      el.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  };

  const getIndentClass = (level: number) => {
    switch (level) {
      case 1:
        return "pl-2 font-medium";
      case 2:
        return "pl-4 text-[11.5px]";
      case 3:
        return "pl-6 text-[11px]";
      case 4:
        return "pl-8 text-[11px] opacity-90";
      case 5:
        return "pl-10 text-[10.5px] opacity-80";
      case 6:
        return "pl-12 text-[10px] opacity-75";
      default:
        return "pl-4 text-[11px]";
    }
  };

  return (
    <aside
      aria-label="Document outline"
      className={`transition-all duration-200 ease-out border-r border-[var(--fluent-border-divider)] bg-[var(--fluent-bg-sidebar)] flex flex-col flex-shrink-0 h-full overflow-hidden ${
        isSidebarOpen
          ? "w-[var(--fluent-sidebar-width)] opacity-100"
          : "w-0 opacity-0 pointer-events-none border-r-0"
      }`}
    >
      {/* Sidebar Header */}
      <div className="h-10 px-3 flex items-center justify-between border-b border-[var(--fluent-border-divider)] select-none flex-shrink-0">
        <div className="flex items-center gap-2">
          <ListTree className="w-4 h-4 text-[var(--fluent-accent)]" />
          <span className="text-[12px] font-semibold text-[var(--fluent-text-primary)]">
            Outline
          </span>
          {headings.length > 0 ? (
            <span className="px-1.5 py-0.2 rounded-full text-[10px] font-mono bg-[var(--fluent-bg-subtle-hover)] text-[var(--fluent-text-tertiary)]">
              {headings.length}
            </span>
          ) : csvColumns.length > 0 ? (
            <span className="px-1.5 py-0.2 rounded-full text-[10px] font-mono bg-[var(--fluent-bg-subtle-hover)] text-[var(--fluent-text-tertiary)]">
              {csvColumns.length}
            </span>
          ) : null}
        </div>
        <IconButton
          icon={<X className="w-3.5 h-3.5" />}
          label="Close outline sidebar"
          tooltip="Close (Ctrl+B)"
          size="sm"
          onClick={() => setSidebarOpen(false)}
        />
      </div>

      {/* Headings List, CSV Columns, or Empty State */}
      {csvColumns.length > 0 ? (
        <nav
          ref={navRef}
          role="navigation"
          aria-label="CSV columns"
          className="flex-1 overflow-y-auto p-2 space-y-0.5 select-none"
        >
          {csvColumns.map((col, idx) => (
            <div
              key={`${col}-${idx}`}
              className="w-full text-left py-1.5 px-2 rounded-[var(--fluent-radius-sm)] flex items-center gap-1.5 text-[11.5px] text-[var(--fluent-text-secondary)]"
            >
              <span className="text-[10px] font-mono text-[var(--fluent-text-tertiary)] w-4 text-right flex-shrink-0">
                {idx + 1}
              </span>
              <span className="truncate">{col || `Column ${idx + 1}`}</span>
            </div>
          ))}
        </nav>
      ) : headings.length === 0 ? (
        <div className="flex-1 p-4 flex flex-col items-center justify-center text-center select-none overflow-y-auto">
          <div className="w-10 h-10 rounded-full bg-[var(--fluent-bg-subtle-hover)] border border-[var(--fluent-border-subtle)] flex items-center justify-center text-[var(--fluent-text-tertiary)] mb-3">
            <FileQuestion className="w-5 h-5" />
          </div>
          <h3 className="text-[13px] font-medium text-[var(--fluent-text-primary)] mb-1">
            No Outline Available
          </h3>
          <p className="text-[11px] text-[var(--fluent-text-secondary)] leading-relaxed max-w-[200px]">
            Document headings (# H1, ## H2) will appear here once an open document with headings is active.
          </p>
        </div>
      ) : (
        <nav
          ref={navRef}
          role="navigation"
          aria-label="Table of contents"
          className="flex-1 overflow-y-auto p-2 space-y-0.5 select-none"
        >
          {headings.map((heading) => {
            const isActive = activeHeadingId === heading.id;
            return (
              <button
                key={heading.id}
                type="button"
                onClick={() => handleHeadingClick(heading)}
                className={`w-full text-left py-1.5 pr-2 rounded-[var(--fluent-radius-sm)] flex items-center gap-1.5 transition-colors group ${
                  getIndentClass(heading.level)
                } ${
                  isActive
                    ? "bg-[var(--fluent-accent-subtle)] text-[var(--fluent-accent)] font-semibold"
                    : "text-[var(--fluent-text-secondary)] hover:text-[var(--fluent-text-primary)] hover:bg-[var(--fluent-bg-subtle-hover)]"
                }`}
              >
                <Hash
                  className={`w-3 h-3 flex-shrink-0 ${
                    isActive
                      ? "text-[var(--fluent-accent)]"
                      : "text-[var(--fluent-text-tertiary)] group-hover:text-[var(--fluent-text-secondary)] opacity-60"
                  }`}
                />
                <span className="truncate">{heading.text}</span>
              </button>
            );
          })}
        </nav>
      )}
    </aside>
  );
}
