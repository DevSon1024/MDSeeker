import { useState } from "react";
import {
  FileCode,
  Copy,
  Check,
  Link2,
  Unlink,
  Save,
  FilePlus2,
  Wand2,
  Minimize2,
  Loader2,
  AlertCircle,
} from "lucide-react";
import { Tooltip } from "@/components/common/Tooltip";

import { SourceLanguage } from "./SourceEditorExtensions";

interface SourceToolbarProps {
  fileName?: string;
  language?: SourceLanguage;
  lineCount: number;
  charCount: number;
  rawContent: string;
  isDirty?: boolean;
  isSaving?: boolean;
  onSave?: () => void;
  onSaveAs?: () => void;
  onFormatJson?: () => string | null;
  onMinifyJson?: () => string | null;
  onFormatSvg?: () => string | null;
  onMinifySvg?: () => string | null;
  showSyncToggle?: boolean;
  isSyncEnabled?: boolean;
  onToggleSync?: () => void;
}

export function SourceToolbar({
  fileName,
  language = "markdown",
  lineCount,
  charCount,
  rawContent,
  isDirty = false,
  isSaving = false,
  onSave,
  onSaveAs,
  onFormatJson,
  onMinifyJson,
  onFormatSvg,
  onMinifySvg,
  showSyncToggle,
  isSyncEnabled = true,
  onToggleSync,
}: SourceToolbarProps) {
  const [copied, setCopied] = useState(false);
  const [formatError, setFormatError] = useState<string | null>(null);

  const handleCopyAll = async () => {
    try {
      await navigator.clipboard.writeText(rawContent);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch (err) {
      console.warn("Failed to copy source content:", err);
    }
  };

  const handleFormat = () => {
    const formatter = language === "svg" ? onFormatSvg : onFormatJson;
    if (!formatter) return;
    const err = formatter();
    setFormatError(err);
    if (err) {
      setTimeout(() => setFormatError(null), 3500);
    }
  };

  const handleMinify = () => {
    const minifier = language === "svg" ? onMinifySvg : onMinifyJson;
    if (!minifier) return;
    const err = minifier();
    setFormatError(err);
    if (err) {
      setTimeout(() => setFormatError(null), 3500);
    }
  };

  return (
    <div
      role="toolbar"
      aria-label="Source editor toolbar"
      className="h-[34px] flex items-center justify-between px-3 border-b border-[var(--fluent-border-divider)] bg-[var(--fluent-bg-mica)] text-[11px] text-[var(--fluent-text-secondary)] select-none flex-shrink-0 gap-2"
    >
      {/* Left: File, language, and modified status */}
      <div className="flex items-center gap-2 min-w-0 truncate">
        <div className="flex items-center gap-1.5 font-medium text-[var(--fluent-text-primary)] truncate">
          <FileCode className="w-3.5 h-3.5 text-[var(--fluent-accent)] flex-shrink-0" />
          <span className="truncate">{fileName || "source.md"}</span>
        </div>

        <span className="px-1.5 py-0.5 rounded-[var(--fluent-radius-xs)] bg-[var(--fluent-bg-subtle-hover)] border border-[var(--fluent-border-subtle)] text-[10px] font-mono text-[var(--fluent-text-tertiary)] flex-shrink-0">
          {language === "json"
            ? "JSON"
            : language === "mdx"
            ? "MDX"
            : language === "csv"
            ? "CSV"
            : language === "svg"
            ? "SVG"
            : "Markdown"}
        </span>

        {isDirty && (
          <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-[var(--fluent-radius-xs)] bg-[var(--fluent-accent-subtle)] text-[10px] font-semibold text-[var(--fluent-accent)] flex-shrink-0">
            Modified
          </span>
        )}

        {formatError && (
          <span
            role="status"
            className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-[var(--fluent-radius-xs)] bg-rose-500/10 border border-rose-500/30 text-[10px] text-rose-600 dark:text-rose-400 truncate max-w-[200px]"
            title={formatError}
          >
            <AlertCircle className="w-2.5 h-2.5 flex-shrink-0" />
            <span className="truncate">{formatError}</span>
          </span>
        )}
      </div>

      {/* Right: Stats, JSON format/minify, Save, Save As, Sync toggle, Copy */}
      <div className="flex items-center gap-1.5 flex-shrink-0">
        <div className="hidden md:flex items-center gap-1.5 text-[var(--fluent-text-tertiary)] font-mono text-[10.5px] mr-1">
          <span>{lineCount.toLocaleString()} lines</span>
          <span>·</span>
          <span>{charCount.toLocaleString()} chars</span>
        </div>

        {((language === "json" && onFormatJson) || (language === "svg" && onFormatSvg)) && (
          <Tooltip
            content={language === "svg" ? "Format SVG (2-space indent)" : "Format JSON (2-space indent)"}
            position="bottom"
          >
            <button
              type="button"
              onClick={handleFormat}
              aria-label={language === "svg" ? "Format SVG" : "Format JSON"}
              className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-[var(--fluent-radius-sm)] border border-[var(--fluent-border-subtle)] bg-[var(--fluent-bg-card)] hover:bg-[var(--fluent-bg-subtle-hover)] text-[10.5px] text-[var(--fluent-text-primary)] transition-colors"
            >
              <Wand2 className="w-3 h-3 text-[var(--fluent-accent)]" />
              <span className="hidden sm:inline">Format</span>
            </button>
          </Tooltip>
        )}

        {((language === "json" && onMinifyJson) || (language === "svg" && onMinifySvg)) && (
          <Tooltip
            content={language === "svg" ? "Minify SVG" : "Minify JSON"}
            position="bottom"
          >
            <button
              type="button"
              onClick={handleMinify}
              aria-label={language === "svg" ? "Minify SVG" : "Minify JSON"}
              className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-[var(--fluent-radius-sm)] border border-[var(--fluent-border-subtle)] bg-[var(--fluent-bg-card)] hover:bg-[var(--fluent-bg-subtle-hover)] text-[10.5px] text-[var(--fluent-text-primary)] transition-colors"
            >
              <Minimize2 className="w-3 h-3 text-[var(--fluent-text-secondary)]" />
              <span className="hidden sm:inline">Minify</span>
            </button>
          </Tooltip>
        )}

        {onSave && (
          <Tooltip content="Save (Ctrl+S)" position="bottom">
            <button
              type="button"
              onClick={onSave}
              disabled={!isDirty || isSaving}
              aria-label="Save document"
              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-[var(--fluent-radius-sm)] text-[10.5px] font-medium transition-colors ${
                isDirty
                  ? "bg-[var(--fluent-accent)] text-white hover:opacity-90"
                  : "border border-[var(--fluent-border-subtle)] bg-[var(--fluent-bg-card)] text-[var(--fluent-text-tertiary)] opacity-60 cursor-not-allowed"
              }`}
            >
              {isSaving ? (
                <Loader2 className="w-3 h-3 animate-spin" />
              ) : (
                <Save className="w-3 h-3" />
              )}
              <span className="hidden sm:inline">Save</span>
            </button>
          </Tooltip>
        )}

        {onSaveAs && (
          <Tooltip content="Save As (Ctrl+Shift+S)" position="bottom">
            <button
              type="button"
              onClick={onSaveAs}
              aria-label="Save document as"
              className="p-1 rounded-[var(--fluent-radius-sm)] text-[var(--fluent-text-secondary)] hover:text-[var(--fluent-text-primary)] hover:bg-[var(--fluent-bg-subtle-hover)] transition-colors"
            >
              <FilePlus2 className="w-3.5 h-3.5" />
            </button>
          </Tooltip>
        )}

        {/* Sync Scroll Toggle in Split View */}
        {showSyncToggle && onToggleSync && (
          <Tooltip
            content={isSyncEnabled ? "Disable synchronized scrolling" : "Enable synchronized scrolling"}
            position="bottom"
          >
            <button
              type="button"
              onClick={onToggleSync}
              aria-label={isSyncEnabled ? "Disable scroll sync" : "Enable scroll sync"}
              className={`p-1 rounded-[var(--fluent-radius-sm)] transition-colors ${
                isSyncEnabled
                  ? "text-[var(--fluent-accent)] bg-[var(--fluent-accent-subtle)]"
                  : "text-[var(--fluent-text-tertiary)] hover:text-[var(--fluent-text-primary)]"
              }`}
            >
              {isSyncEnabled ? <Link2 className="w-3.5 h-3.5" /> : <Unlink className="w-3.5 h-3.5" />}
            </button>
          </Tooltip>
        )}

        {/* Copy All Action */}
        <Tooltip content="Copy full source to clipboard" position="bottom">
          <button
            type="button"
            onClick={handleCopyAll}
            aria-label={copied ? "Full source copied" : "Copy full source"}
            className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-[var(--fluent-radius-sm)] border border-[var(--fluent-border-subtle)] bg-[var(--fluent-bg-card)] hover:bg-[var(--fluent-bg-subtle-hover)] text-[10.5px] transition-colors"
          >
            {copied ? (
              <>
                <Check className="w-3 h-3 text-emerald-500" />
                <span className="text-emerald-600 dark:text-emerald-400 font-medium">Copied</span>
              </>
            ) : (
              <>
                <Copy className="w-3 h-3" />
                <span className="hidden sm:inline">Copy All</span>
              </>
            )}
          </button>
        </Tooltip>
      </div>
    </div>
  );
}
