"use client";

import { sanitizeHtml } from "@kumo-toban/backend/convex/lib/sanitizeHtml";

/**
 * A comment's stored HTML. Sanitized again here, with the allow-list the
 * backend applies on write, so bodies saved before it did are harmless too.
 */
export function CommentBody({ html }: { html: string }) {
  return (
    <div
      className="prose prose-sm dark:prose-invert mt-1 max-w-none text-sm"
      dangerouslySetInnerHTML={{ __html: sanitizeHtml(html) }}
    />
  );
}
