/**
 * The one rule for files uploaded to an issue (attachments, inline media,
 * MCP media, upload links). Pure (no Convex imports): the web imports the
 * size limit from here too.
 */

import { mimeFromContentType } from "./commentMedia";

/** Ceiling for any uploaded attachment. See docs/adr/0002-video-attachments.md. */
export const MAX_ATTACHMENT_MB = 100;
export const MAX_ATTACHMENT_BYTES = MAX_ATTACHMENT_MB * 1024 * 1024;

/** Types a browser runs as code when someone opens the storage URL, and executables. Any `+xml` type too. */
const BLOCKED_TYPES = new Set([
  "text/html", "text/xml", "application/xml",
  "text/javascript", "application/javascript", "application/x-javascript", "text/ecmascript", "application/ecmascript",
  "application/x-msdownload", "application/x-msdos-program", "application/vnd.microsoft.portable-executable",
  "application/x-executable", "application/x-msi", "application/x-sh",
]);

/**
 * Why an uploaded file can't be used, or null, in words fit for anyone,
 * including upload-link guests. Pass what storage holds
 * (`ctx.db.system.get(storageId)`, or the bytes an action is about to store),
 * never the size or type a client claims.
 * A mutation can't delete the refused file: Convex rolls the delete back with
 * the error. It stays unreferenced, with no URL handed out,
 * like any upload a client abandons.
 */
export function uploadProblem(file: { size: number; contentType?: string | null }): string | null {
  if (file.size > MAX_ATTACHMENT_BYTES) return `Files can be up to ${MAX_ATTACHMENT_MB} MB.`;
  const type = mimeFromContentType(file.contentType ?? null);
  // Typeless too: Convex serves those with no Content-Type and no nosniff, so a browser sniffs.
  if (!type || BLOCKED_TYPES.has(type) || type.endsWith("+xml")) return "This file type isn't allowed.";
  return null;
}

/**
 * Bytes as the Blob that gets stored, checked as stored: a Blob drops a type it can't parse
 * (`text/plain;\u0100` becomes ""), so checking the caller's type instead would let a typeless file through.
 */
export function uploadBlob(bytes: Uint8Array, mimeType: string): { blob: Blob; refused: string | null } {
  const blob = new Blob([bytes.buffer as ArrayBuffer], { type: mimeType });
  return { blob, refused: uploadProblem({ size: blob.size, contentType: blob.type }) };
}
