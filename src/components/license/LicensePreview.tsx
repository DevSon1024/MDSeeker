import React, { forwardRef, useMemo, useState } from "react";
import { Check, Copy, Scale } from "lucide-react";

export interface LicensePreviewProps {
  rawContent: string;
  onScroll?: React.UIEventHandler<HTMLDivElement>;
}

/**
 * Heuristically detects common open-source license names from raw license text.
 */
export function detectLicenseName(rawContent: string): string {
  const lower = rawContent.toLowerCase();

  if (
    lower.includes("mit license") ||
    lower.includes("permission is hereby granted, free of charge")
  ) {
    return "MIT";
  }

  if (lower.includes("apache license") && lower.includes("version 2.0")) {
    return "Apache-2.0";
  }

  if (lower.includes("gnu lesser general public license")) {
    return "LGPL";
  }

  if (lower.includes("gnu general public license")) {
    if (lower.includes("version 3")) return "GPLv3";
    if (lower.includes("version 2")) return "GPLv2";
    return "GPL";
  }

  if (lower.includes("redistribution and use in source and binary forms")) {
    if (lower.includes("neither the name")) {
      return "BSD 3-Clause";
    }
    return "BSD 2-Clause";
  }

  if (
    lower.includes("isc license") ||
    lower.includes(
      "permission to use, copy, modify, and/or distribute this software for any purpose with or without fee"
    )
  ) {
    return "ISC";
  }

  if (lower.includes("mozilla public license") && lower.includes("2.0")) {
    return "MPL 2.0";
  }

  if (
    lower.includes("this is free and unencumbered software released into the public domain") ||
    lower.includes("the unlicense")
  ) {
    return "Unlicense";
  }

  return "Custom License";
}

export const LicensePreview = forwardRef<HTMLDivElement, LicensePreviewProps>(
  function LicensePreview({ rawContent, onScroll }, ref) {
    const [copied, setCopied] = useState(false);

    const licenseName = useMemo(() => detectLicenseName(rawContent), [rawContent]);

    const stats = useMemo(() => {
      const trimmed = rawContent.trim();
      const lineCount = rawContent.length === 0 ? 0 : rawContent.split("\n").length;
      const wordCount = trimmed.length === 0 ? 0 : trimmed.split(/\s+/).length;
      return { lineCount, wordCount };
    }, [rawContent]);

    const paragraphs = useMemo(() => {
      if (!rawContent.trim()) return [];
      return rawContent
        .replace(/\r\n/g, "\n")
        .split(/\n\s*\n/)
        .map((p) => p.trimEnd())
        .filter((p) => p.length > 0);
    }, [rawContent]);

    const handleCopy = async () => {
      try {
        await navigator.clipboard.writeText(rawContent);
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
      } catch {
        // Ignore clipboard permission errors in restricted contexts
      }
    };

    return (
      <div
        ref={ref}
        onScroll={onScroll}
        role="region"
        aria-label="License document preview"
        className="flex-1 h-full overflow-y-auto bg-[var(--fluent-bg-window)] text-[var(--fluent-text-primary)] px-6 py-8 sm:px-12 sm:py-10"
      >
        <div className="max-w-3xl mx-auto w-full space-y-6">
          {/* Fluent License Metadata Header Card */}
          <div className="rounded-[var(--fluent-radius-lg)] border border-[var(--fluent-border-card)] bg-[var(--fluent-bg-card)] px-4 py-3 shadow-xs flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-8 h-8 rounded-[var(--fluent-radius-md)] bg-[var(--fluent-accent-subtle)] text-[var(--fluent-accent)] flex items-center justify-center flex-shrink-0">
                <Scale className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span className="text-[13px] font-semibold text-[var(--fluent-text-primary)]">
                    Software License
                  </span>
                  <span className="px-2 py-0.5 rounded-[var(--fluent-radius-xs)] bg-[var(--fluent-accent-subtle)] text-[var(--fluent-accent)] font-mono text-[11px] font-semibold">
                    {licenseName}
                  </span>
                </div>
                <p className="text-[11px] text-[var(--fluent-text-secondary)] font-mono mt-0.5">
                  {stats.lineCount.toLocaleString()} lines · {stats.wordCount.toLocaleString()} words
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={handleCopy}
              aria-label="Copy license text"
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-[var(--fluent-radius-sm)] border border-[var(--fluent-border-subtle)] bg-[var(--fluent-bg-window)] hover:bg-[var(--fluent-bg-subtle-hover)] text-[11.5px] font-medium text-[var(--fluent-text-primary)] transition-colors"
            >
              {copied ? (
                <>
                  <Check className="w-3.5 h-3.5 text-emerald-500" />
                  <span>Copied</span>
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5 text-[var(--fluent-text-secondary)]" />
                  <span>Copy</span>
                </>
              )}
            </button>
          </div>

          {/* License Body */}
          {paragraphs.length === 0 ? (
            <div className="p-6 rounded-[var(--fluent-radius-lg)] border border-[var(--fluent-border-subtle)] bg-[var(--fluent-bg-card)] text-[12.5px] text-[var(--fluent-text-secondary)] text-center">
              License document is empty.
            </div>
          ) : (
            <article className="rounded-[var(--fluent-radius-lg)] border border-[var(--fluent-border-card)] bg-[var(--fluent-bg-card)] p-6 sm:p-8 space-y-4 shadow-xs">
              {paragraphs.map((paragraph, idx) => (
                <p
                  key={idx}
                  className="text-[14px] leading-relaxed text-[var(--fluent-text-primary)] whitespace-pre-wrap break-words font-sans"
                >
                  {paragraph}
                </p>
              ))}
            </article>
          )}
        </div>
      </div>
    );
  }
);
