"use client";

import * as React from "react";
import { useEditor, EditorContent, ReactRenderer } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import Placeholder from "@tiptap/extension-placeholder";
import LinkExtension from "@tiptap/extension-link";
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
import tippy from "tippy.js";
import type { Instance as TippyInstance } from "tippy.js";
import { useMutation } from "convex/react";
import { api } from "@kumo-toban/backend/convex/_generated/api";
import type { Id } from "@kumo-toban/backend/convex/_generated/dataModel";
import { IMAGE_CLASS, MENTION_CLASS } from "@kumo-toban/backend/convex/lib/richTextClasses";
import { toast } from "sonner";
import { getErrorMessage, cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Check, X } from "lucide-react";
import { EditorToolbar } from "@/components/issues/editor-toolbar";
import { FileAttachment } from "@/components/issues/file-attachment-extension";
import {
  VideoAttachment,
  isVideo,
  MAX_VIDEO_BYTES,
} from "@/components/issues/video-attachment-extension";
import { MentionList } from "@/components/issues/mention-list";
import type { MentionUser } from "@/components/issues/mention-list";

/** What a description can hold, mentions aside. */
const EXTENSIONS = [
  StarterKit.configure({
    heading: { levels: [1, 2, 3] },
    link: false,
    underline: false,
  }),
  Placeholder.configure({
    placeholder: "Add a description",
    showOnlyWhenEditable: false,
  }),
  LinkExtension.configure({
    openOnClick: false,
    autolink: true,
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
];

/** The description of an issue that doesn't exist yet. Files go with the issue, so the form around it takes them. */
export function DescriptionDraft({
  content,
  onChange,
  className,
}: {
  /** Read once: remount it to change what it holds. */
  content: string;
  /** The HTML, or nothing when it is empty. */
  onChange: (html: string) => void;
  className?: string;
}) {
  const editor = useEditor({
    immediatelyRender: false,
    extensions: EXTENSIONS,
    content,
    onUpdate: ({ editor }) => onChange(editor.isEmpty ? "" : editor.getHTML()),
    editorProps: {
      attributes: {
        role: "textbox",
        "aria-multiline": "true",
        "aria-label": "Description",
        class: "prose prose-sm dark:prose-invert max-w-none outline-none [&>:first-child]:mt-0 [&>:last-child]:mb-0",
      },
    },
  });
  return <EditorContent editor={editor} className={className} />;
}

export function IssueDescriptionEditor({
  content,
  onSave,
  editable = true,
  issueId,
  members = [],
}: {
  content?: string;
  onSave?: (html: string) => void;
  editable?: boolean;
  issueId?: string;
  members?: MentionUser[];
}) {
  const [isEditing, setIsEditing] = React.useState(false);
  const [isDirty, setIsDirty] = React.useState(false);
  const toolbarOpenRef = React.useRef(false);
  const blurTimeoutRef = React.useRef<ReturnType<typeof setTimeout> | null>(
    null
  );
  const lastSavedContentRef = React.useRef<string>(content || "");

  const generateUploadUrl = useMutation(api.attachments.generateUploadUrl);
  const addFile = useMutation(api.attachments.addFile);
  const resolveStorageUrl = useMutation(api.attachments.resolveStorageUrl);

  const onSaveRef = React.useRef(onSave);
  onSaveRef.current = onSave;

  const membersRef = React.useRef(members);
  membersRef.current = members;

  const editor = useEditor({
    immediatelyRender: false,
    extensions: [
      ...EXTENSIONS,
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
    content: content || "",
    editable: isEditing && editable,
    onFocus: () => {
      if (blurTimeoutRef.current) {
        clearTimeout(blurTimeoutRef.current);
        blurTimeoutRef.current = null;
      }
    },
    onBlur: ({ editor: ed }) => {
      if (blurTimeoutRef.current) {
        clearTimeout(blurTimeoutRef.current);
      }
      blurTimeoutRef.current = setTimeout(() => {
        if (toolbarOpenRef.current) return;
        const html = ed.getHTML();
        if (html !== lastSavedContentRef.current && html !== "<p></p>") {
          onSave?.(html);
          lastSavedContentRef.current = html;
        }
        setIsDirty(false);
        setIsEditing(false);
      }, 200);
    },
    onUpdate: ({ editor: ed }) => {
      const html = ed.getHTML();
      const dirty = html !== lastSavedContentRef.current && html !== "<p></p>";
      setIsDirty(dirty);
    },
    editorProps: {
      attributes: {
        class:
          "prose prose-sm dark:prose-invert max-w-none focus:outline-none min-h-[80px] px-3 py-2",
      },
      handlePaste: (_view, event) => {
        const files = event.clipboardData?.files;
        if (files && files.length > 0) {
          for (const file of Array.from(files)) {
            if (file.type.startsWith("image/")) {
              event.preventDefault();
              void uploadAndInsertImage(file);
              return true;
            }
            if (isVideo(file.type)) {
              event.preventDefault();
              void uploadAndInsertVideo(file);
              return true;
            }
            event.preventDefault();
            void uploadAndInsertFile(file);
            return true;
          }
        }
        return false;
      },
      handleDrop: (_view, event) => {
        const files = event.dataTransfer?.files;
        if (files && files.length > 0) {
          for (const file of Array.from(files)) {
            if (file.type.startsWith("image/")) {
              event.preventDefault();
              void uploadAndInsertImage(file);
              return true;
            }
            if (isVideo(file.type)) {
              event.preventDefault();
              void uploadAndInsertVideo(file);
              return true;
            }
            event.preventDefault();
            void uploadAndInsertFile(file);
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

      await addFile({
        issueId: issueId as Id<"issues">,
        storageId,
        name: file.name,
        type: "image",
        mimeType: file.type,
        size: file.size,
      });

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

  async function uploadStoredFile(
    file: File,
    type: "video" | "file",
  ): Promise<string | null> {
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
    await addFile({
      issueId: issueId as Id<"issues">,
      storageId,
      name: file.name,
      type,
      mimeType: file.type,
      size: file.size,
    });
    return await resolveStorageUrl({
      issueId: issueId as Id<"issues">,
      storageId,
    });
  }

  async function uploadAndInsertVideo(file: File) {
    if (!editor || !issueId) {
      toast.error("Cannot upload video without an issue context");
      return;
    }
    if (file.size > MAX_VIDEO_BYTES) {
      toast.error(
        "Videos must be 100 MB or smaller. Trim it, or add a link to it instead.",
      );
      return;
    }
    const toastId = toast.loading(`Uploading ${file.name}...`);
    try {
      const url = await uploadStoredFile(file, "video");
      if (!url) throw new Error("Failed to resolve video URL");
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
      const url = await uploadStoredFile(file, "file");
      if (!url) throw new Error("Failed to resolve file URL");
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
    } catch (error) {
      toast.error(getErrorMessage(error, "Failed to upload file"), {
        id: toastId,
      });
    }
  }

  function handleFileUpload() {
    const input = document.createElement("input");
    input.type = "file";
    input.accept =
      "video/*,.pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.txt,.csv,.zip,.rar,.7z,.rtf,.odt,.ods,.odp";
    input.onchange = () => {
      const file = input.files?.[0];
      if (!file) return;
      if (isVideo(file.type)) void uploadAndInsertVideo(file);
      else void uploadAndInsertFile(file);
    };
    input.click();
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

  // Update content when it changes from outside
  React.useEffect(() => {
    if (editor && content !== undefined && !editor.isFocused) {
      const currentHtml = editor.getHTML();
      if (currentHtml !== content) {
        editor.commands.setContent(content || "");
      }
      lastSavedContentRef.current = content || "";
    }
  }, [content, editor]);

  // Update editable state
  React.useEffect(() => {
    if (editor) {
      editor.setEditable(isEditing && editable);
    }
  }, [isEditing, editable, editor]);

  // Flush unsaved changes on unmount
  React.useEffect(() => {
    return () => {
      if (blurTimeoutRef.current) {
        clearTimeout(blurTimeoutRef.current);
      }
      // Save any pending changes before unmount
      if (editor && !editor.isDestroyed) {
        const html = editor.getHTML();
        if (html !== lastSavedContentRef.current && html !== "<p></p>") {
          onSaveRef.current?.(html);
        }
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editor]);

  const handleToolbarOpenChange = React.useCallback(
    (open: boolean) => {
      toolbarOpenRef.current = open;
      if (!open && isEditing && editor && !editor.isFocused) {
        blurTimeoutRef.current = setTimeout(() => {
          if (toolbarOpenRef.current) return;
          const html = editor.getHTML();
          if (html !== lastSavedContentRef.current && html !== "<p></p>") {
            onSave?.(html);
            lastSavedContentRef.current = html;
          }
          setIsDirty(false);
          setIsEditing(false);
        }, 150);
      }
    },
    [isEditing, editor, onSave]
  );

  function handleClick() {
    if (editable && !isEditing) {
      setIsEditing(true);
      // Focus editor after state update
      setTimeout(() => editor?.commands.focus("end"), 0);
    }
  }

  function handleSave() {
    if (!editor) return;
    const html = editor.getHTML();
    if (html !== lastSavedContentRef.current && html !== "<p></p>") {
      onSave?.(html);
      lastSavedContentRef.current = html;
    }
    setIsDirty(false);
    setIsEditing(false);
  }

  function handleCancel() {
    if (!editor) return;
    editor.commands.setContent(lastSavedContentRef.current || "");
    setIsDirty(false);
    setIsEditing(false);
  }

  return (
    <div
      onClick={handleClick}
      className={cn(
        "rounded-md border transition-colors focus-within:border-ring focus-within:ring-1 focus-within:ring-ring",
        isEditing
          ? "border-input"
          : "border-transparent hover:border-border cursor-text",
        !content && !isEditing && "text-muted-foreground"
      )}
    >
      {isEditing && editable && (
        <EditorToolbar
          editor={editor}
          onImageUpload={issueId ? handleImageUpload : undefined}
          onFileUpload={issueId ? handleFileUpload : undefined}
          onOpenChange={handleToolbarOpenChange}
        />
      )}
      <EditorContent editor={editor} />
      {isEditing && editable && (
        <div
          className="flex items-center justify-end gap-1.5 border-t px-2 py-1.5"
          onMouseDown={(e) => e.preventDefault()}
        >
          <Button
            variant="ghost"
            size="sm"
            onClick={handleCancel}
            className="h-7 text-xs"
          >
            <X className="size-3.5" />
            Cancel
          </Button>
          <Button
            size="sm"
            onClick={handleSave}
            disabled={!isDirty}
            className="h-7 text-xs"
          >
            <Check className="size-3.5" />
            Save
          </Button>
        </div>
      )}
    </div>
  );
}
