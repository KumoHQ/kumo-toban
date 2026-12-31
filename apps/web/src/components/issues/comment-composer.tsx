"use client";

import * as React from "react";
import { useEditor, EditorContent, ReactRenderer } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import Placeholder from "@tiptap/extension-placeholder";
import UnderlineExtension from "@tiptap/extension-underline";
import { TextStyle } from "@tiptap/extension-text-style";
import Color from "@tiptap/extension-color";
import TaskList from "@tiptap/extension-task-list";
import TaskItem from "@tiptap/extension-task-item";
import ImageExtension from "@tiptap/extension-image";
import { Table } from "@tiptap/extension-table";
import TableRow from "@tiptap/extension-table-row";
import TableCell from "@tiptap/extension-table-cell";
import TableHeader from "@tiptap/extension-table-header";
import Mention from "@tiptap/extension-mention";
import LinkExtension from "@tiptap/extension-link";
import tippy from "tippy.js";
import type { Instance as TippyInstance } from "tippy.js";
import { useMutation } from "convex/react";
import { api } from "@kumo-toban/backend/convex/_generated/api";
import type { Id } from "@kumo-toban/backend/convex/_generated/dataModel";
import { IMAGE_CLASS, MENTION_CLASS } from "@kumo-toban/backend/convex/lib/richTextClasses";
import { toast } from "sonner";
import { getErrorMessage } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { EditorToolbar } from "@/components/issues/editor-toolbar";
import { FileAttachment } from "@/components/issues/file-attachment-extension";
import {
  VideoAttachment,
  isVideo,
  MAX_VIDEO_BYTES,
} from "@/components/issues/video-attachment-extension";
import { MentionList } from "@/components/issues/mention-list";
import type { MentionUser } from "@/components/issues/mention-list";

export function CommentComposer({
  onSubmit,
  issueId,
  members = [],
  compact,
}: {
  /** Returns whether the comment was saved; the text stays in the box if not. */
  onSubmit: (body: string) => Promise<boolean>;
  issueId?: string;
  members?: MentionUser[];
  /** One line until it has focus or text in it. */
  compact?: boolean;
}) {
  const [isOpen, setIsOpen] = React.useState(!compact);
  const [isSubmitting, setIsSubmitting] = React.useState(false);
  const submittingRef = React.useRef(false);

  const generateUploadUrl = useMutation(api.attachments.generateUploadUrl);
  const resolveStorageUrl = useMutation(api.attachments.resolveStorageUrl);
  const addFile = useMutation(api.attachments.addFile);

  const membersRef = React.useRef(members);
  membersRef.current = members;

  const editor = useEditor({
    immediatelyRender: false,
    extensions: [
      StarterKit.configure({
        heading: false,
        link: false,
        underline: false,
      }),
      Placeholder.configure({
        placeholder: "Write a comment",
      }),
      UnderlineExtension,
      TextStyle,
      Color,
      TaskList,
      TaskItem.configure({ nested: true }),
      ImageExtension.configure({
        HTMLAttributes: {
          class: IMAGE_CLASS,
        },
      }),
      FileAttachment,
      VideoAttachment,
      Table.configure({ resizable: true }),
      TableRow,
      TableCell,
      TableHeader,
      LinkExtension.configure({
        openOnClick: false,
        autolink: true,
      }),
      ...(members.length > 0
        ? [
            Mention.configure({
              HTMLAttributes: {
                class: MENTION_CLASS,
              },
              suggestion: {
                items: ({ query }: { query: string }) =>
                  membersRef.current
                    .filter((m) =>
                      m.name.toLowerCase().includes(query.toLowerCase())
                    )
                    .slice(0, 8),
                render: () => {
                  let component: ReactRenderer;
                  let popup: TippyInstance[];

                  return {
                    onStart: (props: Record<string, any>) => {
                      component = new ReactRenderer(MentionList, {
                        props,
                        editor: props.editor,
                      });
                      if (!props.clientRect) return;
                      popup = tippy("body", {
                        getReferenceClientRect: props.clientRect,
                        appendTo: () => document.body,
                        content: component.element,
                        showOnCreate: true,
                        interactive: true,
                        trigger: "manual",
                        placement: "bottom-start",
                      });
                    },
                    onUpdate: (props: Record<string, any>) => {
                      component?.updateProps(props);
                      if (popup?.[0] && props.clientRect) {
                        popup[0].setProps({
                          getReferenceClientRect: props.clientRect,
                        });
                      }
                    },
                    onKeyDown: (props: Record<string, any>) => {
                      if (props.event.key === "Escape") {
                        popup?.[0]?.hide();
                        return true;
                      }
                      return (
                        (component?.ref as any)?.onKeyDown(props) ?? false
                      );
                    },
                    onExit: () => {
                      popup?.[0]?.destroy();
                      component?.destroy();
                    },
                  };
                },
              },
            }),
          ]
        : []),
    ],
    content: "",
    editorProps: {
      attributes: {
        class:
          "prose prose-sm dark:prose-invert max-w-none focus:outline-none min-h-[60px] px-3 py-2",
      },
      handleKeyDown: (_view, event) => {
        if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
          event.preventDefault();
          handleSubmit();
          return true;
        }
        return false;
      },
      handlePaste: (_view, event) => {
        const files = event.clipboardData?.files;
        if (files && files.length > 0) {
          for (const file of Array.from(files)) {
            event.preventDefault();
            if (file.type.startsWith("image/")) {
              void uploadAndInsertImage(file);
            } else if (isVideo(file.type)) {
              void uploadAndInsertVideo(file);
            } else {
              void uploadAndInsertFile(file);
            }
            return true;
          }
        }
        return false;
      },
      handleDrop: (_view, event) => {
        const files = event.dataTransfer?.files;
        if (files && files.length > 0) {
          for (const file of Array.from(files)) {
            event.preventDefault();
            if (file.type.startsWith("image/")) {
              void uploadAndInsertImage(file);
            } else if (isVideo(file.type)) {
              void uploadAndInsertVideo(file);
            } else {
              void uploadAndInsertFile(file);
            }
            return true;
          }
        }
        return false;
      },
    },
  });

  async function uploadAndInsertImage(file: File) {
    if (!editor || !issueId) {
      toast.error("Cannot upload image without an issue context");
      return;
    }

    try {
      const uploadUrl = await generateUploadUrl({
        issueId: issueId as Id<"issues">,
      });

      const response = await fetch(uploadUrl, {
        method: "POST",
        headers: { "Content-Type": file.type },
        body: file,
      });

      const { storageId } = (await response.json()) as {
        storageId: Id<"_storage">;
      };

      const url = await resolveStorageUrl({
        issueId: issueId as Id<"issues">,
        storageId,
      });
      if (url) {
        editor.chain().focus().setImage({ src: url, alt: file.name }).run();
      }
    } catch (error) {
      const msg = getErrorMessage(error, "Failed to upload image");
      toast.error(msg);
    }
  }

  function handleImageUpload() {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = "image/*";
    input.onchange = () => {
      const file = input.files?.[0];
      if (file) {
        void uploadAndInsertImage(file);
      }
    };
    input.click();
  }

  async function uploadAndInsertVideo(file: File) {
    if (!editor || !issueId) {
      toast.error("Cannot upload video without an issue context");
      return;
    }

    if (file.size > MAX_VIDEO_BYTES) {
      toast.error(
        `Videos must be 100 MB or smaller. Trim it, or add a link to it instead.`,
      );
      return;
    }

    const toastId = toast.loading(`Uploading ${file.name}...`);

    try {
      const uploadUrl = await generateUploadUrl({
        issueId: issueId as Id<"issues">,
      });

      const response = await fetch(uploadUrl, {
        method: "POST",
        headers: { "Content-Type": file.type },
        body: file,
      });
      if (!response.ok) throw new Error("Upload failed");

      const { storageId } = (await response.json()) as {
        storageId: Id<"_storage">;
      };

      // Unlike images and files in a comment, a video is recorded as an
      // attachment. Without a row there is no way to list or delete it, and a
      // 100 MB file would sit in storage forever.
      await addFile({
        issueId: issueId as Id<"issues">,
        storageId,
        name: file.name,
        type: "video",
        mimeType: file.type,
        size: file.size,
      });

      const url = await resolveStorageUrl({
        issueId: issueId as Id<"issues">,
        storageId,
      });
      if (url) {
        editor
          .chain()
          .focus()
          .insertVideoAttachment({
            src: url,
            fileName: file.name,
            fileSize: file.size,
            mimeType: file.type || "video/mp4",
          })
          .run();
        toast.success(`Attached ${file.name}`, { id: toastId });
      } else {
        toast.error("Failed to resolve video URL", { id: toastId });
      }
    } catch (error) {
      toast.error(getErrorMessage(error, "Failed to upload video"), {
        id: toastId,
      });
    }
  }

  async function uploadAndInsertFile(file: File) {
    if (!editor || !issueId) {
      toast.error("Cannot upload file without an issue context");
      return;
    }

    const toastId = toast.loading(`Uploading ${file.name}...`);

    try {
      const uploadUrl = await generateUploadUrl({
        issueId: issueId as Id<"issues">,
      });

      const response = await fetch(uploadUrl, {
        method: "POST",
        headers: { "Content-Type": file.type },
        body: file,
      });

      if (!response.ok) throw new Error("Upload failed");

      const { storageId } = (await response.json()) as {
        storageId: Id<"_storage">;
      };

      const url = await resolveStorageUrl({
        issueId: issueId as Id<"issues">,
        storageId,
      });
      if (url) {
        editor
          .chain()
          .focus()
          .insertFileAttachment({
            href: url,
            fileName: file.name,
            fileSize: file.size,
            mimeType: file.type || "application/octet-stream",
          })
          .run();
        toast.success(`Attached ${file.name}`, { id: toastId });
      } else {
        toast.error("Failed to resolve file URL", { id: toastId });
      }
    } catch (error) {
      const msg = getErrorMessage(error, "Failed to upload file");
      toast.error(msg, { id: toastId });
    }
  }

  function handleFileUpload() {
    const input = document.createElement("input");
    input.type = "file";
    input.accept =
      "video/*,.pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.txt,.csv,.zip,.rar,.7z,.rtf,.odt,.ods,.odp";
    input.onchange = () => {
      const file = input.files?.[0];
      if (file) {
        if (isVideo(file.type)) void uploadAndInsertVideo(file);
        else void uploadAndInsertFile(file);
      }
    };
    input.click();
  }

  const hasText = () => !!editor && !["", "<p></p>"].includes(editor.getHTML());

  async function handleSubmit() {
    if (!editor || !hasText() || submittingRef.current) return;

    submittingRef.current = true;
    setIsSubmitting(true);
    const sent = editor.getHTML();
    // What was written while it was on its way stays.
    if ((await onSubmit(sent)) && editor.getHTML() === sent) editor.commands.clearContent();
    submittingRef.current = false;
    setIsSubmitting(false);
  }

  return (
    <div
      data-open={isOpen || undefined}
      onFocus={() => setIsOpen(true)}
      onBlur={(e) => {
        if (compact && !hasText() && !e.currentTarget.contains(e.relatedTarget)) setIsOpen(false);
      }}
      className={cn(
        "min-w-0 rounded-md border border-input focus-within:border-ring focus-within:ring-1 focus-within:ring-ring",
        !isOpen && "[&_.tiptap]:min-h-0 [&_.tiptap]:py-[3px]",
      )}
    >
      {isOpen && (
        <EditorToolbar
          editor={editor}
          onImageUpload={issueId ? handleImageUpload : undefined}
          onFileUpload={issueId ? handleFileUpload : undefined}
        />
      )}
      <EditorContent editor={editor} className={cn(compact && "max-h-[40svh] overflow-y-auto")} />
      {isOpen && (
        <div className="flex items-center justify-between gap-2 border-t px-2 py-1.5">
          <span className="truncate pl-1 text-xs text-muted-foreground">
            Cmd+Enter to submit
          </span>
          <Button
            size="sm"
            variant="outline"
            onClick={handleSubmit}
            disabled={isSubmitting}
          >
            Comment
          </Button>
        </div>
      )}
    </div>
  );
}
