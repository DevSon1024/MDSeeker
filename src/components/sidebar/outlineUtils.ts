import { BlockNode, InlineNode, MarkdownDocument } from "@/types/markdown";

export const OUTLINE_SCROLL_OFFSET = 24;
export const OUTLINE_SCROLL_TOLERANCE = 8;

export interface OutlineHeading {
  id: string;
  text: string;
  level: number;
}

/**
 * Finds the scrollable reader container enclosing a heading element.
 */
export function findScrollableReaderContainer(headingEl: HTMLElement): HTMLElement | null {
  const explicitContainer = headingEl.closest(
    '[aria-label="Split reading pane"], [aria-label="Markdown document content"]'
  );
  if (explicitContainer instanceof HTMLElement) {
    return explicitContainer;
  }

  let current = headingEl.parentElement;
  while (current && current !== document.body && current !== document.documentElement) {
    const style = window.getComputedStyle(current);
    const overflowY = style.overflowY;
    if (
      (overflowY === "auto" || overflowY === "scroll") &&
      current.scrollHeight > current.clientHeight
    ) {
      return current;
    }
    current = current.parentElement;
  }

  return null;
}

/**
 * Computes which heading should be highlighted as active based on scroll position
 * relative to the reader container using the unified OUTLINE_SCROLL_OFFSET.
 */
export function computeActiveHeadingId(
  headings: OutlineHeading[],
  container: HTMLElement | null
): string | null {
  const headingElements = headings
    .map((h) => ({ id: h.id, el: document.getElementById(h.id) }))
    .filter((item): item is { id: string; el: HTMLElement } => item.el !== null);

  if (headingElements.length === 0) return null;

  const containerTop = container ? container.getBoundingClientRect().top : 0;
  const threshold = OUTLINE_SCROLL_OFFSET + OUTLINE_SCROLL_TOLERANCE;
  let currentActiveId = headingElements[0].id;

  for (const item of headingElements) {
    const relativeTop = item.el.getBoundingClientRect().top - containerTop;
    if (relativeTop <= threshold) {
      currentActiveId = item.id;
    } else {
      break;
    }
  }

  return currentActiveId;
}

/**
 * Extracts plain text recursively from an array of InlineNode.
 */
export function inlinesToPlainText(inlines: InlineNode[]): string {
  let text = "";
  for (const node of inlines) {
    switch (node.type) {
      case "text":
        text += node.value;
        break;
      case "code":
        text += node.code;
        break;
      case "inlineMath":
        text += node.math;
        break;
      case "emphasis":
      case "strong":
      case "strikethrough":
      case "link":
        text += inlinesToPlainText(node.content);
        break;
      case "image":
        text += node.alt;
        break;
      case "softBreak":
      case "hardBreak":
        text += " ";
        break;
      default:
        break;
    }
  }
  return text.trim();
}

/**
 * Generates a clean URL/DOM-safe slug from heading inlines.
 */
export function inlinesToSlug(inlines: InlineNode[]): string {
  const plain = inlinesToPlainText(inlines);
  const slug = plain
    .toLowerCase()
    .replace(/[^\w\s-]/g, "")
    .trim()
    .replace(/\s+/g, "-");
  return slug || "heading";
}

/**
 * Extracts all headings (H1–H6) in document order, assigning stable and unique IDs.
 */
export function extractOutline(doc: MarkdownDocument | null): OutlineHeading[] {
  if (!doc || !doc.blocks) return [];

  const headings: OutlineHeading[] = [];
  const idCounts = new Map<string, number>();

  function scan(blocks: BlockNode[]) {
    for (const block of blocks) {
      if (block.type === "heading") {
        const text = inlinesToPlainText(block.content) || `Heading ${block.level}`;
        const baseId = block.id || inlinesToSlug(block.content);

        const count = idCounts.get(baseId) || 0;
        idCounts.set(baseId, count + 1);
        const uniqueId = count === 0 ? baseId : `${baseId}-${count}`;

        headings.push({
          id: uniqueId,
          text,
          level: block.level,
        });
      } else if (block.type === "blockquote") {
        scan(block.content);
      } else if (block.type === "list") {
        for (const item of block.items) {
          scan(item.content);
        }
      } else if (block.type === "mdxJsxElement") {
        scan(block.children);
      }
    }
  }

  scan(doc.blocks);
  return headings;
}
