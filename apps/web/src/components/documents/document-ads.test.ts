/** Run: bun apps/web/src/components/documents/document-ads.test.ts */
import assert from "node:assert/strict";
import { FileText, Sheet, Presentation } from "lucide-react";
import {
  getDocIcon,
  docIconHueClass,
  FOLDER_ICON_HUE_CLASS,
} from "@/components/documents/document-ads";

// icon by mimeType
assert.equal(getDocIcon("application/vnd.google-apps.spreadsheet"), Sheet);
assert.equal(getDocIcon("application/vnd.google-apps.presentation"), Presentation);
assert.equal(getDocIcon("application/vnd.google-apps.document"), FileText);

// hue class by mimeType
assert.equal(docIconHueClass("application/vnd.google-apps.spreadsheet"), "text-[var(--success)]");
assert.equal(docIconHueClass("application/vnd.google-apps.presentation"), "text-[var(--chart-3)]");
assert.equal(docIconHueClass("application/vnd.google-apps.document"), "text-[var(--information)]");

// folder constant
assert.equal(FOLDER_ICON_HUE_CLASS, "text-muted-foreground");

console.log("document-ads: all assertions passed");
