import { Node, mergeAttributes } from "@tiptap/core";
import { FILE_CHIP_CLASS } from "@kumo-toban/backend/convex/lib/richTextClasses";

/** Format bytes to human-readable size string. */
export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/** Choose an emoji icon based on MIME type. */
export function getFileIcon(mimeType: string): string {
  if (mimeType.startsWith("application/pdf")) return "\uD83D\uDCC4";
  if (mimeType.includes("word") || mimeType.includes("document"))
    return "\uD83D\uDCC3";
  if (mimeType.includes("spreadsheet") || mimeType.includes("excel"))
    return "\uD83D\uDCCA";
  if (mimeType.includes("presentation") || mimeType.includes("powerpoint"))
    return "\uD83D\uDCBD";
  if (mimeType.includes("zip") || mimeType.includes("compressed"))
    return "\uD83D\uDDDC\uFE0F";
  if (mimeType.startsWith("text/")) return "\uD83D\uDCC4";
  return "\uD83D\uDCCE";
}

export interface FileAttachmentOptions {
  HTMLAttributes: Record<string, unknown>;
}

declare module "@tiptap/core" {
  interface Commands<ReturnType> {
    fileAttachment: {
      insertFileAttachment: (attrs: {
        href: string;
        fileName: string;
        fileSize: number;
        mimeType: string;
      }) => ReturnType;
    };
  }
}

export const FileAttachment = Node.create<FileAttachmentOptions>({
  name: "fileAttachment",

  group: "inline",
  inline: true,
  atom: true,

  addOptions() {
    return {
      HTMLAttributes: {},
    };
  },

  addAttributes() {
    return {
      href: { default: null },
      fileName: {
        default: "file",
        parseHTML: (el) => el.getAttribute("data-file-name"),
        renderHTML: (attrs) => ({ "data-file-name": attrs.fileName }),
      },
      fileSize: {
        default: 0,
        parseHTML: (el) => Number(el.getAttribute("data-file-size") ?? 0),
        renderHTML: (attrs) => ({ "data-file-size": String(attrs.fileSize) }),
      },
      mimeType: {
        default: "application/octet-stream",
        parseHTML: (el) => el.getAttribute("data-mime-type"),
        renderHTML: (attrs) => ({ "data-mime-type": attrs.mimeType }),
      },
    };
  },

  parseHTML() {
    return [{ tag: 'a[data-type="file-attachment"]' }];
  },

  renderHTML({ node, HTMLAttributes }) {
    const { fileName, fileSize, mimeType } = node.attrs;
    const icon = getFileIcon(mimeType as string);
    const sizeStr = fileSize ? ` (${formatFileSize(fileSize as number)})` : "";
    const maxLen = 40;
    const displayName =
      (fileName as string).length > maxLen
        ? (fileName as string).slice(0, maxLen - 3) + "..."
        : fileName;

    return [
      "a",
      mergeAttributes(this.options.HTMLAttributes, HTMLAttributes, {
        "data-type": "file-attachment",
        target: "_blank",
        rel: "noopener noreferrer",
        title: fileName,
        class: FILE_CHIP_CLASS,
      }),
      `${icon} ${displayName}${sizeStr}`,
    ];
  },

  addCommands() {
    return {
      insertFileAttachment:
        (attrs) =>
        ({ commands }) =>
          commands.insertContent({ type: this.name, attrs }),
    };
  },
});
