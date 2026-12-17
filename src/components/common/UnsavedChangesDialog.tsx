import React, { useState } from "react";
import { AlertTriangle, Save, Trash2, X } from "lucide-react";
import { useUIStore } from "@/stores/uiStore";
import { useDocumentStore } from "@/stores/documentStore";

export const UnsavedChangesDialog: React.FC = () => {
  const pendingCloseIds = useUIStore((s) => s.pendingCloseIds);
  const clearPendingClose = useUIStore((s) => s.clearPendingClose);
  const documents = useDocumentStore((s) => s.documents);
  const saveDocument = useDocumentStore((s) => s.saveDocument);
  const closeDocument = useDocumentStore((s) => s.closeDocument);
  const [isSaving, setIsSaving] = useState(false);

  if (!pendingCloseIds || pendingCloseIds.length === 0) return null;

  const dirtyTargets = documents.filter(
    (d) => pendingCloseIds.includes(d.id) && d.isDirty
  );

  if (dirtyTargets.length === 0) {
    return null;
  }

  const handleSaveAndClose = async () => {
    setIsSaving(true);
    try {
      for (const doc of dirtyTargets) {
        const ok = await saveDocument(doc.id);
        if (!ok) {
          setIsSaving(false);
          return;
        }
      }
      for (const id of pendingCloseIds) {
        closeDocument(id);
      }
      clearPendingClose();
    } finally {
      setIsSaving(false);
    }
  };

  const handleDiscardAndClose = () => {
    for (const id of pendingCloseIds) {
      closeDocument(id);
    }
    clearPendingClose();
  };

  const titleText =
    dirtyTargets.length === 1
      ? `Save changes to "${dirtyTargets[0].fileName}"?`
      : `Save changes to ${dirtyTargets.length} modified documents?`;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="unsaved-changes-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs animate-in fade-in duration-150"
      onClick={(e) => {
        if (e.target === e.currentTarget && !isSaving) {
          clearPendingClose();
        }
      }}
    >
      <div className="w-full max-w-md rounded-[var(--fluent-radius-lg)] bg-[var(--fluent-bg-card)] border border-[var(--fluent-border-card)] shadow-[var(--fluent-shadow-flyout)] overflow-hidden select-none animate-in zoom-in-95 duration-150">
        <div className="flex items-start justify-between px-5 pt-5 pb-3">
          <div className="flex items-start gap-3">
            <div className="p-2 rounded-[var(--fluent-radius-md)] bg-amber-500/15 text-amber-500 flex-shrink-0">
              <AlertTriangle className="w-5 h-5" />
            </div>
            <div>
              <h2
                id="unsaved-changes-title"
                className="text-[14px] font-semibold text-[var(--fluent-text-primary)]"
              >
                {titleText}
              </h2>
              <p className="text-[12px] text-[var(--fluent-text-secondary)] mt-1 leading-relaxed">
                Your unsaved edits will be lost if you close without saving.
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={isSaving}
            onClick={clearPendingClose}
            aria-label="Cancel close"
            className="p-1 rounded-[var(--fluent-radius-sm)] text-[var(--fluent-text-secondary)] hover:text-[var(--fluent-text-primary)] hover:bg-[var(--fluent-bg-subtle-hover)]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex items-center justify-end gap-2 px-5 py-3.5 border-t border-[var(--fluent-border-divider)] bg-[var(--fluent-bg-subtle-hover)]">
          <button
            type="button"
            disabled={isSaving}
            onClick={clearPendingClose}
            className="px-3 py-1.5 rounded-[var(--fluent-radius-md)] text-[12px] font-medium border border-[var(--fluent-border-card)] bg-[var(--fluent-bg-card)] text-[var(--fluent-text-primary)] hover:bg-[var(--fluent-bg-subtle-hover)] transition-colors"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={isSaving}
            onClick={handleDiscardAndClose}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[var(--fluent-radius-md)] text-[12px] font-medium border border-rose-500/30 bg-rose-500/10 text-rose-600 dark:text-rose-400 hover:bg-rose-500/20 transition-colors"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>Discard</span>
          </button>
          <button
            type="button"
            disabled={isSaving}
            onClick={() => void handleSaveAndClose()}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-[var(--fluent-radius-md)] text-[12px] font-medium bg-[var(--fluent-accent)] text-white hover:opacity-90 transition-opacity disabled:opacity-60"
          >
            <Save className="w-3.5 h-3.5" />
            <span>{isSaving ? "Saving..." : "Save"}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
