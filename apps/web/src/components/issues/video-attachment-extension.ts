import { Node, mergeAttributes } from "@tiptap/core";
import {
  VIDEO_BLOCK_CLASS,
  VIDEO_DOWNLOAD_CLASS,
  VIDEO_PLAYER_CLASS,
} from "@kumo-toban/backend/convex/lib/richTextClasses";
import { MAX_ATTACHMENT_BYTES } from "@kumo-toban/backend/convex/lib/uploads";
import { formatFileSize } from "./file-attachment-extension";

/** Largest video we accept: the server's upload limit. See docs/adr/0002-video-attachments.md. */
export const MAX_VIDEO_BYTES = MAX_ATTACHMENT_BYTES;

export function isVideo(mimeType: string): boolean {
  return mimeType.startsWith("video/");
}

export interface VideoAttachmentOptions {
  HTMLAttributes: Record<string, unknown>;
}

declare module "@tiptap/core" {
  interface Commands<ReturnType> {
    videoAttachment: {
      insertVideoAttachment: (attrs: {
        src: string;
        fileName: string;
        fileSize: number;
        mimeType: string;
      }) => ReturnType;
    };
  }
}

/**
 * A playable video embedded in a description or comment.
 *
 * Comment bodies are rendered with dangerouslySetInnerHTML, so there is no
 * Tiptap and no node view at read time — everything this emits has to work as
 * plain HTML. That rules out reacting to a decode failure in JS, so the
 * download link below the player is always rendered rather than swapped in:
 * when the browser cannot play the codec, the black player is useless but the
 * link beside it still is not.
 */
export const VideoAttachment = Node.create<VideoAttachmentOptions>({
  name: "videoAttachment",

  group: "block",
  atom: true,
  draggable: true,

  addOptions() {
    return { HTMLAttributes: {} };
  },

  addAttributes() {
    return {
      src: {
        default: null,
        parseHTML: (el) => el.querySelector("video")?.getAttribute("src"),
      },
      fileName: {
        default: "video",
        parseHTML: (el) => el.getAttribute("data-file-name"),
        renderHTML: (attrs) => ({ "data-file-name": attrs.fileName }),
      },
      fileSize: {
        default: 0,
        parseHTML: (el) => Number(el.getAttribute("data-file-size") ?? 0),
        renderHTML: (attrs) => ({ "data-file-size": String(attrs.fileSize) }),
      },
      mimeType: {
        default: "video/mp4",
        parseHTML: (el) => el.getAttribute("data-mime-type"),
        renderHTML: (attrs) => ({ "data-mime-type": attrs.mimeType }),
      },
    };
  },

  parseHTML() {
    return [{ tag: 'div[data-type="video-attachment"]' }];
  },

  renderHTML({ node, HTMLAttributes }) {
    const { src, fileName, fileSize, mimeType } = node.attrs;
    const sizeStr = fileSize ? ` (${formatFileSize(fileSize as number)})` : "";

    return [
      "div",
      mergeAttributes(this.options.HTMLAttributes, HTMLAttributes, {
        "data-type": "video-attachment",
        class: VIDEO_BLOCK_CLASS,
      }),
      [
        "video",
        {
          src: src as string,
          controls: "true",
          // Enough for duration and a first frame; the file itself downloads
          // only when someone presses play.
          preload: "metadata",
          playsinline: "true",
          class: VIDEO_PLAYER_CLASS,
        },
      ],
      [
        "a",
        {
          href: src as string,
          target: "_blank",
          rel: "noopener noreferrer",
          download: fileName as string,
          class: VIDEO_DOWNLOAD_CLASS,
          "data-mime-type": mimeType as string,
        },
        `${fileName}${sizeStr} — download`,
      ],
    ];
  },

  addCommands() {
    return {
      insertVideoAttachment:
        (attrs) =>
        ({ commands }) =>
          commands.insertContent({ type: this.name, attrs }),
    };
  },
});
