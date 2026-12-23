export interface DocumentResponse {
  canonical_path: string;
  file_name: string;
  file_extension: string;
  file_size_bytes: number;
  last_modified_timestamp: number | null;
  raw_content: string;
}

export interface DocumentMetadata {
  canonical_path: string;
  file_name: string;
  file_extension: string;
  file_size_bytes: number;
  last_modified_timestamp: number | null;
  is_readonly: boolean;
}

export interface FileErrorResponse {
  code: string;
  message: string;
  path?: string;
  details?: string;
}

export interface ValidationResult {
  is_valid: boolean;
  canonical_path?: string;
  file_name?: string;
  file_size_bytes?: number;
  error?: FileErrorResponse;
}

export type DocumentFileType = "markdown" | "mdx" | "json" | "csv" | "license";

export interface LoadedDocument {
  canonicalPath: string;
  fileName: string;
  fileExtension: string;
  fileType?: DocumentFileType;
  fileSizeBytes: number;
  lastModifiedTimestamp: number | null;
  rawContent: string;
}

export interface OpenDocument {
  id: string;
  canonicalPath: string;
  fileName: string;
  fileExtension: string;
  fileType: DocumentFileType;
  fileSizeBytes: number;
  lastModifiedTimestamp: number | null;
  rawContent: string;
  savedContent: string;

  parsedDocument: import("./markdown").MarkdownDocument | null;

  isLoading: boolean;
  isParsing: boolean;
  isDirty: boolean;
  isSaving?: boolean;
  saveError?: string | null;
  error: FileErrorResponse | null;
  parseError: import("./markdown").ParseError | null;

  lastAccessedAt: number;

  readerScrollPosition: number;
  sourceScrollPosition: number;

  loadGeneration?: number;
}

const LICENSE_FILENAMES = new Set(["license", "licence", "copying", "notice"]);
const LICENSE_PREFIXES = ["license-", "licence-"];

export function inferFileType(extensionOrPath: string, fileName?: string): DocumentFileType {
  const lower = extensionOrPath.toLowerCase();
  if (lower === "json") return "json";
  if (lower === "mdx") return "mdx";
  if (lower === "csv") return "csv";
  if (lower === "license") return "license";

  const candidate = (fileName ?? extensionOrPath).split(/[/\\]/).pop()?.toLowerCase() ?? "";
  if (candidate && !candidate.includes(".")) {
    if (
      LICENSE_FILENAMES.has(candidate) ||
      LICENSE_PREFIXES.some((prefix) => candidate.startsWith(prefix) && candidate.length > prefix.length)
    ) {
      return "license";
    }
  }

  return "markdown";
}

export function isJsonDocument(doc: Pick<LoadedDocument, "fileExtension"> | null | undefined): boolean {
  return !!doc && doc.fileExtension.toLowerCase() === "json";
}

export function isMdxDocument(doc: Pick<LoadedDocument, "fileExtension"> | null | undefined): boolean {
  return !!doc && doc.fileExtension.toLowerCase() === "mdx";
}

export function isCsvDocument(
  doc: Pick<LoadedDocument, "fileExtension" | "fileName" | "fileType"> | null | undefined
): boolean {
  if (!doc) return false;
  return (doc.fileType ?? inferFileType(doc.fileExtension, doc.fileName)) === "csv";
}

export function isLicenseDocument(
  doc: Pick<LoadedDocument, "fileExtension" | "fileName" | "fileType"> | null | undefined
): boolean {
  if (!doc) return false;
  return (doc.fileType ?? inferFileType(doc.fileExtension, doc.fileName)) === "license";
}
