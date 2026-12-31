import { FileText, Sheet, Presentation, type LucideIcon } from "lucide-react";

/** Lucide icon for a Google-Drive mimeType. */
export function getDocIcon(mimeType: string): LucideIcon {
  if (mimeType.includes("spreadsheet")) return Sheet;
  if (mimeType.includes("presentation")) return Presentation;
  return FileText;
}

/** ADS hue class for a doc-type icon. */
export function docIconHueClass(mimeType: string): string {
  if (mimeType.includes("spreadsheet")) return "text-[var(--success)]"; // Sheets green
  if (mimeType.includes("presentation")) return "text-[var(--chart-3)]"; // Slides orange
  return "text-[var(--information)]"; // Docs blue
}

/** ADS hue class for the folder icon. */
export const FOLDER_ICON_HUE_CLASS = "text-muted-foreground"; // the colours are for file types
