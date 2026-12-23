import createDOMPurify from "dompurify";
import "@/components/markdown/utils/htmlSanitizer";

const DOMPurify =
  typeof window !== "undefined"
    ? createDOMPurify(window as unknown as Window & typeof globalThis)
    : createDOMPurify();

export interface SvgMetadata {
  viewBox: string | null;
  width: string | null;
  height: string | null;
  elementCount: number;
}

export type SvgParseResult =
  | { ok: true; sanitizedSvg: string; metadata: SvgMetadata }
  | { ok: false; error: string };

function ensureSvgXmlns(svgMarkup: string): string {
  const match = svgMarkup.match(/<svg(\s[^>]*)?>/i);
  if (!match) return svgMarkup;

  const openTag = match[0];
  if (/\bxmlns\s*=/i.test(openTag)) {
    return svgMarkup;
  }

  const updatedTag =
    openTag === "<svg>"
      ? '<svg xmlns="http://www.w3.org/2000/svg">'
      : openTag.replace(/^<svg\b/i, '<svg xmlns="http://www.w3.org/2000/svg"');

  return svgMarkup.replace(openTag, updatedTag);
}

/**
 * Validates raw SVG XML via DOMParser, extracts root metadata,
 * sanitizes markup with DOMPurify, and ensures xmlns is present for Blob URL rendering.
 */
export function parseAndSanitizeSvg(rawContent: string): SvgParseResult {
  if (!rawContent || rawContent.trim().length === 0) {
    return { ok: false, error: "SVG document is empty." };
  }

  const parser = new DOMParser();
  const parsedDoc = parser.parseFromString(rawContent, "image/svg+xml");

  const parserError = parsedDoc.querySelector("parsererror");
  if (parserError) {
    const rawMsg = parserError.textContent?.replace(/\s+/g, " ").trim() || "Malformed SVG XML.";
    return { ok: false, error: rawMsg };
  }

  const root = parsedDoc.documentElement;
  if (!root || root.tagName.toLowerCase() !== "svg") {
    return { ok: false, error: "Missing root <svg> element." };
  }

  const sanitizedRaw = DOMPurify.sanitize(rawContent, {
    USE_PROFILES: { svg: true, svgFilters: true },
    ADD_ATTR: ["xmlns", "xmlns:xlink", "viewBox", "preserveAspectRatio"],
  });

  if (!sanitizedRaw || !/<svg[\s>]/i.test(sanitizedRaw)) {
    return { ok: false, error: "SVG content could not be sanitized." };
  }

  const sanitizedSvg = ensureSvgXmlns(sanitizedRaw);
  const sanitizedDoc = parser.parseFromString(sanitizedSvg, "image/svg+xml");
  const cleanRoot = sanitizedDoc.documentElement;

  const metadata: SvgMetadata = {
    viewBox: cleanRoot?.getAttribute("viewBox") ?? root.getAttribute("viewBox"),
    width: cleanRoot?.getAttribute("width") ?? root.getAttribute("width"),
    height: cleanRoot?.getAttribute("height") ?? root.getAttribute("height"),
    elementCount: cleanRoot ? sanitizedDoc.querySelectorAll("*").length : parsedDoc.querySelectorAll("*").length,
  };

  return {
    ok: true,
    sanitizedSvg,
    metadata,
  };
}
