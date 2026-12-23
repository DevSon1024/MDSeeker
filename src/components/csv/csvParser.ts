export interface ParsedCsv {
  headers: string[];
  rows: string[][];
  columnCount: number;
  warning: string | null;
}

/**
 * Zero-crash RFC 4180 CSV parser.
 * Handles quoted fields, escaped quotes (""), embedded commas/newlines,
 * \r\n and \n line endings, empty cells, and incomplete edits (unclosed quotes,
 * mismatched column counts) without throwing.
 */
export function parseCsvSafe(rawContent: string): ParsedCsv {
  if (!rawContent || rawContent.trim().length === 0) {
    return {
      headers: [],
      rows: [],
      columnCount: 0,
      warning: null,
    };
  }

  const parsedRows: string[][] = [];
  let currentRow: string[] = [];
  let currentField = "";
  let inQuotes = false;
  let unclosedQuote = false;

  const len = rawContent.length;
  for (let i = 0; i < len; i++) {
    const ch = rawContent[i];

    if (inQuotes) {
      if (ch === '"') {
        if (i + 1 < len && rawContent[i + 1] === '"') {
          currentField += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        currentField += ch;
      }
      continue;
    }

    if (ch === '"' && currentField.length === 0) {
      inQuotes = true;
    } else if (ch === ",") {
      currentRow.push(currentField);
      currentField = "";
    } else if (ch === "\r") {
      if (i + 1 < len && rawContent[i + 1] === "\n") {
        i++;
      }
      currentRow.push(currentField);
      parsedRows.push(currentRow);
      currentRow = [];
      currentField = "";
    } else if (ch === "\n") {
      currentRow.push(currentField);
      parsedRows.push(currentRow);
      currentRow = [];
      currentField = "";
    } else {
      currentField += ch;
    }
  }

  if (inQuotes) {
    unclosedQuote = true;
  }

  // Push final field/row if non-empty or if the line ended with a comma
  if (currentField.length > 0 || currentRow.length > 0) {
    currentRow.push(currentField);
    parsedRows.push(currentRow);
  }

  // Trim trailing completely empty rows
  while (
    parsedRows.length > 0 &&
    parsedRows[parsedRows.length - 1].length === 1 &&
    parsedRows[parsedRows.length - 1][0] === ""
  ) {
    parsedRows.pop();
  }

  if (parsedRows.length === 0) {
    return {
      headers: [],
      rows: [],
      columnCount: 0,
      warning: unclosedQuote ? "Unclosed quote detected — showing best-effort preview." : null,
    };
  }

  const rawHeaders = parsedRows[0];
  const rawBody = parsedRows.slice(1);

  let maxCols = rawHeaders.length;
  let mismatchMessage: string | null = null;

  for (let r = 0; r < rawBody.length; r++) {
    const rowLen = rawBody[r].length;
    if (rowLen !== rawHeaders.length && !mismatchMessage) {
      mismatchMessage = `Row ${r + 1} has ${rowLen} column${rowLen === 1 ? "" : "s"} (expected ${rawHeaders.length}).`;
    }
    if (rowLen > maxCols) {
      maxCols = rowLen;
    }
  }

  const headers = [...rawHeaders];
  while (headers.length < maxCols) {
    headers.push(`Column ${headers.length + 1}`);
  }

  const rows = rawBody.map((row) => {
    if (row.length === maxCols) return row;
    const padded = [...row];
    while (padded.length < maxCols) {
      padded.push("");
    }
    return padded;
  });

  const warning = unclosedQuote
    ? "Unclosed quote detected — showing best-effort preview."
    : mismatchMessage;

  return {
    headers,
    rows,
    columnCount: maxCols,
    warning,
  };
}
