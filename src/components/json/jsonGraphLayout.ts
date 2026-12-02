export type JsonValueType = "string" | "number" | "boolean" | "null" | "object" | "array";

export interface JsonNodeRow {
  key: string;
  displayValue: string;
  valueType: JsonValueType;
  /** Optional CSS color string when string value is a valid hex/rgb/hsl color */
  colorSwatch?: string;
  /** Child node IDs connected from this row (1 for object, N for array of objects/arrays) */
  childNodeIds: string[];
  /** Edge label when connecting from this row */
  edgeLabel?: string;
}

export interface JsonGraphNode {
  id: string;
  path: string;
  nodeType: "object" | "array";
  rows: JsonNodeRow[];
  x: number;
  y: number;
  width: number;
  height: number;
  depth: number;
  /** Number of direct child nodes */
  childCount: number;
  /** Whether this node's children are currently collapsed */
  isCollapsed: boolean;
  /** Searchable text cache */
  searchText: string;
}

export interface JsonGraphEdge {
  id: string;
  sourceId: string;
  targetId: string;
  sourceX: number;
  sourceY: number;
  targetX: number;
  targetY: number;
  label: string;
}

export interface JsonStats {
  isValid: boolean;
  errorMessage?: string;
  rootType: JsonValueType;
  totalNodes: number;
  renderedNodes: number;
  totalKeys: number;
  maxDepth: number;
  autoCollapsed: boolean;
}

export interface JsonGraphResult {
  nodes: JsonGraphNode[];
  edges: JsonGraphEdge[];
  nodeMap: Map<string, JsonGraphNode>;
  bounds: { minX: number; minY: number; maxX: number; maxY: number; width: number; height: number };
  stats: JsonStats;
}

const ROW_HEIGHT = 24;
const NODE_PADDING_Y = 8;
const NODE_PADDING_X = 24;
const MIN_NODE_WIDTH = 165;
const MAX_NODE_WIDTH = 340;
const CHAR_WIDTH_PX = 7.2;
const HORIZONTAL_GAP = 110;
const VERTICAL_GAP = 22;
const AUTO_COLLAPSE_NODE_LIMIT = 350;

const HEX_COLOR_RE = /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/;
const RGB_COLOR_RE = /^(rgb|hsl)a?\(\s*\d{1,3}%?\s*,\s*\d{1,3}%?\s*,\s*\d{1,3}%?(?:\s*,\s*[\d.]+)?\s*\)$/i;

/**
 * Returns a valid CSS color string if the input string represents a color literal.
 */
export function detectColorSwatch(value: string): string | undefined {
  const trimmed = value.trim();
  if (HEX_COLOR_RE.test(trimmed) || RGB_COLOR_RE.test(trimmed)) {
    return trimmed;
  }
  return undefined;
}

export function getJsonValueType(val: unknown): JsonValueType {
  if (val === null) return "null";
  if (Array.isArray(val)) return "array";
  const t = typeof val;
  if (t === "string") return "string";
  if (t === "number") return "number";
  if (t === "boolean") return "boolean";
  return "object";
}

function formatPrimitiveValue(val: unknown, type: JsonValueType): string {
  if (type === "null") return "null";
  if (type === "string") {
    const str = val as string;
    return str.length > 48 ? `${str.slice(0, 45)}...` : str;
  }
  return String(val);
}

interface InternalTreeNode {
  id: string;
  path: string;
  nodeType: "object" | "array";
  rows: JsonNodeRow[];
  children: { node: InternalTreeNode; rowIndex: number; label: string }[];
  depth: number;
  width: number;
  height: number;
  subtreeHeight: number;
  x: number;
  y: number;
  isCollapsed: boolean;
  searchText: string;
}

/**
 * Estimates node width in pixels from its rows.
 */
function computeNodeWidth(rows: JsonNodeRow[], hasColorSwatch: boolean): number {
  let maxChars = 12;
  for (const row of rows) {
    const lineLen = row.key.length + 2 + row.displayValue.length;
    if (lineLen > maxChars) maxChars = lineLen;
  }
  const extra = hasColorSwatch ? 20 : 0;
  const raw = Math.ceil(maxChars * CHAR_WIDTH_PX) + NODE_PADDING_X + extra;
  return Math.max(MIN_NODE_WIDTH, Math.min(raw, MAX_NODE_WIDTH));
}

/**
 * Parses raw JSON text safely and returns either the parsed value or an error message.
 */
export function parseJsonSafe(rawContent: string): {
  ok: true;
  data: unknown;
} | {
  ok: false;
  error: string;
} {
  try {
    const data = JSON.parse(rawContent);
    return { ok: true, data };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Invalid JSON syntax",
    };
  }
}

/**
 * Builds a positioned graph layout from parsed JSON data.
 */
export function buildJsonGraphLayout(
  data: unknown,
  collapsedIds?: Set<string>,
  autoCollapseLarge = true
): JsonGraphResult {
  const rootType = getJsonValueType(data);
  let totalKeys = 0;
  let maxDepth = 0;
  let totalRawNodes = 0;

  // First quick pass or build with node counting
  function countTree(val: unknown, depth: number): void {
    totalRawNodes++;
    if (depth > maxDepth) maxDepth = depth;
    if (val !== null && typeof val === "object") {
      if (Array.isArray(val)) {
        for (const item of val) {
          if (item !== null && typeof item === "object") {
            countTree(item, depth + 1);
          }
        }
      } else {
        const entries = Object.entries(val as Record<string, unknown>);
        totalKeys += entries.length;
        for (const [, v] of entries) {
          if (v !== null && typeof v === "object") {
            if (Array.isArray(v)) {
              for (const item of v) {
                if (item !== null && typeof item === "object") {
                  countTree(item, depth + 1);
                }
              }
            } else {
              countTree(v, depth + 1);
            }
          }
        }
      }
    }
  }

  countTree(data, 0);
  const shouldAutoCollapse = autoCollapseLarge && totalRawNodes > AUTO_COLLAPSE_NODE_LIMIT && !collapsedIds;

  let nodeCounter = 0;

  function buildNode(
    val: unknown,
    path: string,
    depth: number
  ): InternalTreeNode {
    const id = `node_${nodeCounter++}_${path}`;
    const type = getJsonValueType(val);
    const rows: JsonNodeRow[] = [];
    const children: { node: InternalTreeNode; rowIndex: number; label: string }[] = [];
    let hasColorSwatch = false;
    const isCollapsed = collapsedIds ? collapsedIds.has(id) : shouldAutoCollapse && depth >= 2;

    if (type === "object" && val !== null) {
      const entries = Object.entries(val as Record<string, unknown>);
      if (entries.length === 0) {
        rows.push({
          key: "(empty)",
          displayValue: "{}",
          valueType: "object",
          childNodeIds: [],
        });
      } else {
        entries.forEach(([k, v]) => {
          const rowIndex = rows.length;
          const vType = getJsonValueType(v);
          const childPath = path === "$" ? `$.${k}` : `${path}.${k}`;

          if (vType === "object" && v !== null) {
            const subKeys = Object.keys(v as Record<string, unknown>).length;
            const childIds: string[] = [];
            if (subKeys > 0 && !isCollapsed) {
              const childNode = buildNode(v, childPath, depth + 1);
              childIds.push(childNode.id);
              children.push({ node: childNode, rowIndex, label: k });
            }
            rows.push({
              key: k,
              displayValue: subKeys === 0 ? "{}" : `{${subKeys} ${subKeys === 1 ? "key" : "keys"}}`,
              valueType: "object",
              childNodeIds: childIds,
              edgeLabel: k,
            });
          } else if (vType === "array" && Array.isArray(v)) {
            const len = v.length;
            const childIds: string[] = [];
            if (len > 0 && !isCollapsed) {
              // If array contains objects/arrays, connect each directly; if primitives, create a compact array node
              const hasContainers = v.some((item) => item !== null && typeof item === "object");
              if (hasContainers) {
                v.forEach((item, idx) => {
                  const itemPath = `${childPath}[${idx}]`;
                  if (item !== null && typeof item === "object") {
                    const childNode = buildNode(item, itemPath, depth + 1);
                    childIds.push(childNode.id);
                    children.push({ node: childNode, rowIndex, label: k });
                  } else {
                    const primNode = buildPrimitiveWrapperNode(item, itemPath, depth + 1, `[${idx}]`);
                    childIds.push(primNode.id);
                    children.push({ node: primNode, rowIndex, label: k });
                  }
                });
              } else {
                const arrNode = buildNode(v, childPath, depth + 1);
                childIds.push(arrNode.id);
                children.push({ node: arrNode, rowIndex, label: k });
              }
            }
            rows.push({
              key: k,
              displayValue: len === 0 ? "[]" : `[${len} ${len === 1 ? "item" : "items"}]`,
              valueType: "array",
              childNodeIds: childIds,
              edgeLabel: k,
            });
          } else {
            const formatted = formatPrimitiveValue(v, vType);
            const swatch = vType === "string" ? detectColorSwatch(v as string) : undefined;
            if (swatch) hasColorSwatch = true;
            rows.push({
              key: k,
              displayValue: formatted,
              valueType: vType,
              colorSwatch: swatch,
              childNodeIds: [],
            });
          }
        });
      }
    } else if (type === "array" && Array.isArray(val)) {
      if (val.length === 0) {
        rows.push({
          key: "(empty)",
          displayValue: "[]",
          valueType: "array",
          childNodeIds: [],
        });
      } else {
        val.forEach((item, idx) => {
          const rowIndex = rows.length;
          const itemPath = `${path}[${idx}]`;
          const itemType = getJsonValueType(item);
          if (itemType === "object" || itemType === "array") {
            const childIds: string[] = [];
            if (!isCollapsed) {
              const childNode = buildNode(item, itemPath, depth + 1);
              childIds.push(childNode.id);
              children.push({ node: childNode, rowIndex, label: `[${idx}]` });
            }
            const summary =
              itemType === "array"
                ? `[${(item as unknown[]).length} items]`
                : `{${Object.keys(item as Record<string, unknown>).length} keys}`;
            rows.push({
              key: `[${idx}]`,
              displayValue: summary,
              valueType: itemType,
              childNodeIds: childIds,
              edgeLabel: `[${idx}]`,
            });
          } else {
            const formatted = formatPrimitiveValue(item, itemType);
            const swatch = itemType === "string" ? detectColorSwatch(item as string) : undefined;
            if (swatch) hasColorSwatch = true;
            rows.push({
              key: `[${idx}]`,
              displayValue: formatted,
              valueType: itemType,
              colorSwatch: swatch,
              childNodeIds: [],
            });
          }
        });
      }
    } else {
      // Primitive root
      const formatted = formatPrimitiveValue(val, type);
      const swatch = type === "string" ? detectColorSwatch(String(val)) : undefined;
      if (swatch) hasColorSwatch = true;
      rows.push({
        key: "value",
        displayValue: formatted,
        valueType: type,
        colorSwatch: swatch,
        childNodeIds: [],
      });
    }

    const width = computeNodeWidth(rows, hasColorSwatch);
    const height = Math.max(ROW_HEIGHT + NODE_PADDING_Y * 2, rows.length * ROW_HEIGHT + NODE_PADDING_Y * 2);
    const searchText = rows.map((r) => `${r.key} ${r.displayValue}`).join(" ").toLowerCase();

    return {
      id,
      path,
      nodeType: type === "array" ? "array" : "object",
      rows,
      children,
      depth,
      width,
      height,
      subtreeHeight: height,
      x: 0,
      y: 0,
      isCollapsed,
      searchText,
    };
  }

  function buildPrimitiveWrapperNode(
    val: unknown,
    path: string,
    depth: number,
    labelKey: string
  ): InternalTreeNode {
    const id = `node_${nodeCounter++}_${path}`;
    const vType = getJsonValueType(val);
    const formatted = formatPrimitiveValue(val, vType);
    const swatch = vType === "string" ? detectColorSwatch(val as string) : undefined;
    const rows: JsonNodeRow[] = [
      {
        key: labelKey,
        displayValue: formatted,
        valueType: vType,
        colorSwatch: swatch,
        childNodeIds: [],
      },
    ];
    const width = computeNodeWidth(rows, !!swatch);
    const height = ROW_HEIGHT + NODE_PADDING_Y * 2;
    return {
      id,
      path,
      nodeType: "object",
      rows,
      children: [],
      depth,
      width,
      height,
      subtreeHeight: height,
      x: 0,
      y: 0,
      isCollapsed: false,
      searchText: `${labelKey} ${formatted}`.toLowerCase(),
    };
  }

  const root = buildNode(data, "$", 0);

  // Pass 1: Compute subtree heights bottom-up
  function computeSubtreeHeights(node: InternalTreeNode): number {
    if (node.children.length === 0) {
      node.subtreeHeight = node.height;
      return node.subtreeHeight;
    }
    let childrenTotal = 0;
    for (let i = 0; i < node.children.length; i++) {
      childrenTotal += computeSubtreeHeights(node.children[i].node);
      if (i > 0) childrenTotal += VERTICAL_GAP;
    }
    node.subtreeHeight = Math.max(node.height, childrenTotal);
    return node.subtreeHeight;
  }

  computeSubtreeHeights(root);

  // Pass 2: Assign x and y coordinates top-down
  const nodes: JsonGraphNode[] = [];
  const edges: JsonGraphEdge[] = [];
  const nodeMap = new Map<string, JsonGraphNode>();

  function assignCoordinates(node: InternalTreeNode, x: number, topY: number): void {
    node.x = x;
    if (node.children.length === 0) {
      node.y = topY + (node.subtreeHeight - node.height) / 2;
    } else {
      let currentChildTop = topY;
      const childrenBlockHeight = node.children.reduce(
        (acc, c, idx) => acc + c.node.subtreeHeight + (idx > 0 ? VERTICAL_GAP : 0),
        0
      );
      if (node.subtreeHeight > childrenBlockHeight) {
        currentChildTop += (node.subtreeHeight - childrenBlockHeight) / 2;
      }

      for (const childRel of node.children) {
        assignCoordinates(childRel.node, x + node.width + HORIZONTAL_GAP, currentChildTop);
        currentChildTop += childRel.node.subtreeHeight + VERTICAL_GAP;
      }

      const firstChild = node.children[0].node;
      const lastChild = node.children[node.children.length - 1].node;
      const childrenCenterY =
        (firstChild.y + lastChild.y + lastChild.height) / 2;
      node.y = childrenCenterY - node.height / 2;
    }

    const graphNode: JsonGraphNode = {
      id: node.id,
      path: node.path,
      nodeType: node.nodeType,
      rows: node.rows,
      x: node.x,
      y: node.y,
      width: node.width,
      height: node.height,
      depth: node.depth,
      childCount: node.children.length,
      isCollapsed: node.isCollapsed,
      searchText: node.searchText,
    };

    nodes.push(graphNode);
    nodeMap.set(graphNode.id, graphNode);

    // Create edges to children
    for (const childRel of node.children) {
      const sourceY = node.y + NODE_PADDING_Y + childRel.rowIndex * ROW_HEIGHT + ROW_HEIGHT / 2;
      const targetY = childRel.node.y + childRel.node.height / 2;
      edges.push({
        id: `edge_${node.id}_${childRel.node.id}`,
        sourceId: node.id,
        targetId: childRel.node.id,
        sourceX: node.x + node.width,
        sourceY,
        targetX: childRel.node.x,
        targetY,
        label: childRel.label,
      });
    }
  }

  assignCoordinates(root, 40, 40);

  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;

  for (const n of nodes) {
    if (n.x < minX) minX = n.x;
    if (n.y < minY) minY = n.y;
    if (n.x + n.width > maxX) maxX = n.x + n.width;
    if (n.y + n.height > maxY) maxY = n.y + n.height;
  }

  if (!isFinite(minX)) {
    minX = 0;
    minY = 0;
    maxX = 400;
    maxY = 300;
  }

  return {
    nodes,
    edges,
    nodeMap,
    bounds: {
      minX,
      minY,
      maxX,
      maxY,
      width: maxX - minX,
      height: maxY - minY,
    },
    stats: {
      isValid: true,
      rootType,
      totalNodes: totalRawNodes,
      renderedNodes: nodes.length,
      totalKeys,
      maxDepth,
      autoCollapsed: shouldAutoCollapse,
    },
  };
}
