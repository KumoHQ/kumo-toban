/**
 * The `class` values the app writes into comment bodies and issue
 * descriptions: the web editors, MCP, upload links and the phone. The
 * sanitizer (lib/sanitizeHtml.ts) keeps exactly these, so they live in one
 * place. The web's Tailwind build reads this file (`@source` in
 * apps/web/src/index.css).
 */

export const IMAGE_CLASS = "rounded-md max-w-full h-auto";
export const MENTION_CLASS =
  "bg-[var(--lozenge-inprogress-bg)] text-[var(--lozenge-inprogress-text)] rounded-sm px-1 py-0.5 font-medium text-sm";
export const FILE_CHIP_CLASS = "file-attachment-chip";
export const VIDEO_BLOCK_CLASS = "my-2 not-prose";
export const VIDEO_PLAYER_CLASS = "w-full max-h-[320px] rounded-md bg-black object-contain";
export const VIDEO_DOWNLOAD_CLASS = "mt-1 inline-block text-xs text-muted-foreground underline";
