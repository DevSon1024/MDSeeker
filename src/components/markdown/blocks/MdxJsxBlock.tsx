import React from "react";
import { Blocks } from "lucide-react";
import { MdxJsxElementBlock } from "@/types/markdown";
import { MarkdownBlock } from "../MarkdownBlock";

interface MdxJsxBlockProps {
  node: MdxJsxElementBlock;
  docPath?: string;
}

/**
 * Renders PascalCase MDX JSX components as safe, non-executing Fluent preview cards.
 * Displays the component tag badge, props summary, and recursively rendered Markdown children.
 */
export const MdxJsxBlock: React.FC<MdxJsxBlockProps> = ({ node, docPath }) => {
  const hasChildren = node.children.length > 0;

  return (
    <div
      data-mdx-component={node.name}
      className="my-3 rounded-[var(--fluent-radius-md)] border border-[var(--fluent-border-card)] bg-[var(--fluent-bg-card)] shadow-2xs overflow-hidden"
    >
      {/* Component Header Bar */}
      <div className="flex flex-wrap items-center gap-2 px-3 py-1.5 bg-[var(--fluent-bg-subtle-hover)] border-b border-[var(--fluent-border-subtle)] text-[11px]">
        <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-[var(--fluent-radius-xs)] bg-[var(--fluent-accent-subtle)] text-[var(--fluent-accent)] font-mono font-semibold">
          <Blocks className="w-3 h-3" />
          <span>{`<${node.name}${node.isSelfClosing ? " />" : ">"}`}</span>
        </span>

        {node.attributes.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5">
            {node.attributes.map((attr, idx) => (
              <span
                key={`${attr.name}-${idx}`}
                className="inline-flex items-center px-1.5 py-0.5 rounded-[var(--fluent-radius-xs)] bg-[var(--fluent-bg-card)] border border-[var(--fluent-border-subtle)] font-mono text-[10.5px] text-[var(--fluent-text-secondary)]"
              >
                <span className="text-[var(--fluent-text-primary)] font-medium">
                  {attr.name}
                </span>
                {attr.value !== null && (
                  <>
                    <span className="text-[var(--fluent-text-tertiary)]">=</span>
                    <span className="text-emerald-600 dark:text-emerald-400">
                      {attr.value.startsWith("{") ? attr.value : `"${attr.value}"`}
                    </span>
                  </>
                )}
              </span>
            ))}
          </div>
        )}
      </div>

      {/* Recursively Rendered Markdown Children */}
      {hasChildren && (
        <div className="px-4 py-3 space-y-1">
          {node.children.map((child, idx) => (
            <MarkdownBlock key={idx} node={child} docPath={docPath} />
          ))}
        </div>
      )}
    </div>
  );
};
