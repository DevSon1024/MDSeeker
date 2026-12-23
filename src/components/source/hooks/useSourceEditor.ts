import { useEffect, useRef, useCallback, useMemo } from "react";
import { EditorState } from "@codemirror/state";
import {
  EditorView,
  lineNumbers,
  highlightActiveLineGutter,
  highlightActiveLine,
} from "@codemirror/view";
import { openSearchPanel, closeSearchPanel } from "@codemirror/search";
import { history } from "@codemirror/commands";
import {
  createSourceEditorExtensions,
  getLanguageExtension,
  SourceLanguage,
  lineNumbersCompartment,
  highlightActiveLineCompartment,
  lineWrappingCompartment,
  tabSizeCompartment,
  typographyCompartment,
  languageCompartment,
  historyCompartment,
  getTypographyExtension,
} from "../SourceEditorExtensions";
import { getThemeExtension, themeCompartment } from "../SourceEditorTheme";
import { useSettingsStore } from "@/stores/settingsStore";

interface UseSourceEditorProps {
  containerRef: React.RefObject<HTMLDivElement | null>;
  content: string;
  isDark: boolean;
  language?: SourceLanguage;
  documentId?: string | null;
  onChange?: (content: string) => void;
  onScroll?: (scrollTop: number, scrollHeight: number, clientHeight: number) => void;
}

export interface SourceEditorHandle {
  getView: () => EditorView | null;
  openSearch: () => void;
  closeSearch: () => void;
  scrollToRatio: (ratio: number) => void;
  getScrollRatio: () => number;
  scrollToPosition: (pos: number) => void;
  getScrollPosition: () => number;
}

export function useSourceEditor({
  containerRef,
  content,
  isDark,
  language = "markdown",
  documentId,
  onChange,
  onScroll,
}: UseSourceEditorProps): SourceEditorHandle {
  const viewRef = useRef<EditorView | null>(null);
  const onScrollRef = useRef(onScroll);
  onScrollRef.current = onScroll;
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  const sourceSettings = useSettingsStore((s) => s.settings.source);

  // Initialize CodeMirror instance once
  useEffect(() => {
    if (!containerRef.current) return;

    const extensions = createSourceEditorExtensions({
      isDark,
      language,
      settings: sourceSettings,
      onChange: (nextText) => {
        if (onChangeRef.current) {
          onChangeRef.current(nextText);
        }
      },
      onScroll: (top, height, client) => {
        if (onScrollRef.current) {
          onScrollRef.current(top, height, client);
        }
      },
    });

    const state = EditorState.create({
      doc: content,
      extensions,
    });

    const view = new EditorView({
      state,
      parent: containerRef.current,
    });

    viewRef.current = view;

    const scroller = view.scrollDOM;
    const handleNativeScroll = () => {
      if (onScrollRef.current) {
        onScrollRef.current(scroller.scrollTop, scroller.scrollHeight, scroller.clientHeight);
      }
    };
    scroller.addEventListener("scroll", handleNativeScroll, { passive: true });

    return () => {
      scroller.removeEventListener("scroll", handleNativeScroll);
      view.destroy();
      viewRef.current = null;
    };
  }, []); // Only initialize on mount

  // Update content when doc changes without recreating the editor
  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;

    const currentDoc = view.state.doc.toString();
    if (currentDoc !== content) {
      view.dispatch({
        changes: {
          from: 0,
          to: currentDoc.length,
          insert: content,
        },
      });
    }
  }, [content]);

  // Reset undo history when switching to a different document tab
  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    view.dispatch({
      effects: historyCompartment.reconfigure(history()),
    });
  }, [documentId]);

  // Update theme dynamically using Compartment
  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;

    view.dispatch({
      effects: themeCompartment.reconfigure(getThemeExtension(isDark)),
    });
  }, [isDark]);

  // Update language dynamically using Compartment
  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;

    view.dispatch({
      effects: languageCompartment.reconfigure(getLanguageExtension(language)),
    });
  }, [language]);

  // Update source settings dynamically using Compartments
  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;

    view.dispatch({
      effects: [
        lineNumbersCompartment.reconfigure(
          sourceSettings.showLineNumbers ? [lineNumbers(), highlightActiveLineGutter()] : []
        ),
        highlightActiveLineCompartment.reconfigure(
          sourceSettings.highlightActiveLine ? highlightActiveLine() : []
        ),
        lineWrappingCompartment.reconfigure(
          sourceSettings.wordWrap ? EditorView.lineWrapping : []
        ),
        tabSizeCompartment.reconfigure(
          EditorState.tabSize.of(sourceSettings.tabSize)
        ),
        typographyCompartment.reconfigure(
          getTypographyExtension(
            sourceSettings.fontSize,
            sourceSettings.lineHeight,
            sourceSettings.fontFamily
          )
        ),
      ],
    });
  }, [sourceSettings]);

  const openSearch = useCallback(() => {
    if (viewRef.current) {
      openSearchPanel(viewRef.current);
    }
  }, []);

  const closeSearch = useCallback(() => {
    if (viewRef.current) {
      closeSearchPanel(viewRef.current);
    }
  }, []);

  const scrollToRatio = useCallback((ratio: number) => {
    const view = viewRef.current;
    if (!view) return;

    const scroller = view.scrollDOM;
    if (!scroller) return;

    const maxScroll = scroller.scrollHeight - scroller.clientHeight;
    if (maxScroll > 0) {
      scroller.scrollTop = Math.max(0, Math.min(ratio * maxScroll, maxScroll));
    }
  }, []);

  const getScrollRatio = useCallback((): number => {
    const view = viewRef.current;
    if (!view) return 0;

    const scroller = view.scrollDOM;
    if (!scroller) return 0;

    const maxScroll = scroller.scrollHeight - scroller.clientHeight;
    return maxScroll > 0 ? scroller.scrollTop / maxScroll : 0;
  }, []);

  const scrollToPosition = useCallback((pos: number) => {
    const view = viewRef.current;
    if (!view) return;
    const scroller = view.scrollDOM;
    if (scroller) {
      scroller.scrollTop = pos;
    }
  }, []);

  const getScrollPosition = useCallback((): number => {
    const view = viewRef.current;
    if (!view) return 0;
    return view.scrollDOM ? view.scrollDOM.scrollTop : 0;
  }, []);

  const getView = useCallback(() => viewRef.current, []);

  return useMemo(
    () => ({
      getView,
      openSearch,
      closeSearch,
      scrollToRatio,
      getScrollRatio,
      scrollToPosition,
      getScrollPosition,
    }),
    [
      getView,
      openSearch,
      closeSearch,
      scrollToRatio,
      getScrollRatio,
      scrollToPosition,
      getScrollPosition,
    ]
  );
}
