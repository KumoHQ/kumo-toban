"use client";

import * as React from "react";
import type { Editor } from "@tiptap/react";
// Side-effect imports to register extension-specific command types on ChainedCommands
import "@tiptap/extension-text-style";
import "@tiptap/extension-table";
import {
  Bold,
  Italic,
  Underline,
  Strikethrough,
  Code,
  List,
  ListOrdered,
  ListChecks,
  Quote,
  Minus,
  Link,
  Unlink,
  ImageIcon,
  TableIcon,
  CodeSquare,
  AtSign,
  SmileIcon,
  ChevronDown,
  Palette,
  Paperclip,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";

// ---------------------------------------------------------------------------
// Types & constants
// ---------------------------------------------------------------------------

interface EditorToolbarProps {
  editor: Editor | null;
  onImageUpload?: () => void;
  onFileUpload?: () => void;
  onOpenChange?: (open: boolean) => void;
}

type HeadingLevel = 1 | 2 | 3;

interface HeadingOption {
  label: string;
  level: HeadingLevel | null;
}

const HEADING_OPTIONS: HeadingOption[] = [
  { label: "Normal text", level: null },
  { label: "Heading 1", level: 1 },
  { label: "Heading 2", level: 2 },
  { label: "Heading 3", level: 3 },
];

interface ColorPreset {
  label: string;
  value: string | null; // null = "inherit" / default
}

const COLOR_PRESETS: ColorPreset[] = [
  { label: "Default", value: null },
  { label: "Gray", value: "#6B6E76" },
  { label: "Brown", value: "#974F0C" },
  { label: "Orange", value: "#E06C00" },
  { label: "Yellow", value: "#946F00" },
  { label: "Green", value: "#4C6B1F" },
  { label: "Blue", value: "#1868DB" },
  { label: "Purple", value: "#803FA5" },
  { label: "Pink", value: "#943D73" },
  { label: "Red", value: "#AE2E24" },
];

const EMOJI_SET = [
  "👍", "👎", "😄", "🎉", "😕", "❤️",
  "🚀", "👀", "🔥", "💯", "✅", "❌",
  "⚠️", "💡", "🐛", "🎯", "📝", "🔧",
  "✨", "🏗️", "📦", "🔒", "⏰", "🎨",
];

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function ToolbarSeparator() {
  return <div className="mx-0.5 h-6 w-px shrink-0 bg-border" />;
}

function ToolbarButton({
  active,
  disabled,
  onClick,
  title,
  children,
  className,
}: {
  active?: boolean;
  disabled?: boolean;
  onClick?: () => void;
  title?: string;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <Button
      type="button"
      variant="ghost"
      size="icon-sm"
      title={title}
      aria-label={title}
      disabled={disabled}
      onClick={onClick}
      className={cn(active && "bg-accent text-foreground", className)}
    >
      {children}
    </Button>
  );
}

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------

export function EditorToolbar({ editor, onImageUpload, onFileUpload, onOpenChange }: EditorToolbarProps) {
  const [linkUrl, setLinkUrl] = React.useState("");
  const [linkPopoverOpen, setLinkPopoverOpen] = React.useState(false);
  const [headingOpen, setHeadingOpen] = React.useState(false);
  const [colorOpen, setColorOpen] = React.useState(false);
  const [emojiOpen, setEmojiOpen] = React.useState(false);

  const anyOpen = headingOpen || colorOpen || linkPopoverOpen || emojiOpen;
  const prevAnyOpenRef = React.useRef(anyOpen);
  React.useEffect(() => {
    if (prevAnyOpenRef.current !== anyOpen) {
      prevAnyOpenRef.current = anyOpen;
      onOpenChange?.(anyOpen);
    }
  }, [anyOpen, onOpenChange]);

  if (!editor) return null;

  // ---- Heading helpers ----
  const activeHeading = HEADING_OPTIONS.find((opt) =>
    opt.level ? editor.isActive("heading", { level: opt.level }) : false
  );
  const headingLabel = activeHeading?.label ?? "Normal text";

  function setHeading(level: HeadingLevel | null) {
    if (level) {
      editor!.chain().focus().toggleHeading({ level }).run();
    } else {
      editor!.chain().focus().setParagraph().run();
    }
  }

  // ---- Link helpers ----
  function handleSetLink() {
    if (!linkUrl) return;
    const url = linkUrl.startsWith("http") ? linkUrl : `https://${linkUrl}`;
    editor!.chain().focus().extendMarkRange("link").setLink({ href: url }).run();
    setLinkUrl("");
    setLinkPopoverOpen(false);
  }

  function handleUnlink() {
    editor!.chain().focus().unsetLink().run();
    setLinkUrl("");
    setLinkPopoverOpen(false);
  }

  function handleLinkPopoverOpen(open: boolean) {
    setLinkPopoverOpen(open);
    if (open) {
      const existingHref = editor!.getAttributes("link").href as string | undefined;
      setLinkUrl(existingHref ?? "");
    }
  }

  // ---- Color helper ----
  function setColor(color: string | null) {
    if (color) {
      editor!.chain().focus().setColor(color).run();
    } else {
      editor!.chain().focus().unsetColor().run();
    }
  }

  // ---- Current color ----
  const currentColor = (editor.getAttributes("textStyle").color as string | undefined) ?? null;

  return (
    <div
      onMouseDown={(e) => {
        const target = e.target as HTMLElement;
        if (!target.closest("input, textarea, [contenteditable]")) {
          e.preventDefault();
        }
      }}
      className="flex flex-wrap items-center gap-0.5 border-b px-1.5 py-1"
    >
      {/* ---- Group 1: Headings ---- */}
      <DropdownMenu open={headingOpen} onOpenChange={setHeadingOpen}>
        <DropdownMenuTrigger
          render={
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="gap-1 px-2 text-xs"
            />
          }
        >
          {headingLabel}
          <ChevronDown className="size-3" />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" sideOffset={4}>
          {HEADING_OPTIONS.map((opt) => (
            <DropdownMenuItem
              key={opt.label}
              onClick={() => setHeading(opt.level)}
              className={cn(
                opt.level === null && !activeHeading && "bg-accent"
              )}
            >
              {opt.level ? (
                <span
                  className={cn(
                    "font-semibold",
                    opt.level === 1 && "text-lg",
                    opt.level === 2 && "text-base",
                    opt.level === 3 && "text-sm"
                  )}
                >
                  {opt.label}
                </span>
              ) : (
                <span className="text-sm">{opt.label}</span>
              )}
            </DropdownMenuItem>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>

      <ToolbarSeparator />

      {/* ---- Group 2: Text formatting ---- */}
      <ToolbarButton
        title="Bold"
        active={editor.isActive("bold")}
        onClick={() => editor.chain().focus().toggleBold().run()}
      >
        <Bold className="size-3.5" />
      </ToolbarButton>
      <ToolbarButton
        title="Italic"
        active={editor.isActive("italic")}
        onClick={() => editor.chain().focus().toggleItalic().run()}
      >
        <Italic className="size-3.5" />
      </ToolbarButton>
      <ToolbarButton
        title="Underline"
        active={editor.isActive("underline")}
        onClick={() => editor.chain().focus().toggleUnderline().run()}
      >
        <Underline className="size-3.5" />
      </ToolbarButton>
      <ToolbarButton
        title="Strikethrough"
        active={editor.isActive("strike")}
        onClick={() => editor.chain().focus().toggleStrike().run()}
      >
        <Strikethrough className="size-3.5" />
      </ToolbarButton>
      <ToolbarButton
        title="Inline code"
        active={editor.isActive("code")}
        onClick={() => editor.chain().focus().toggleCode().run()}
      >
        <Code className="size-3.5" />
      </ToolbarButton>

      <ToolbarSeparator />

      {/* ---- Group 3: Text color ---- */}
      <DropdownMenu open={colorOpen} onOpenChange={setColorOpen}>
        <DropdownMenuTrigger
          render={
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              title="Text color"
              aria-label="Text color"
            />
          }
        >
          <Palette className="size-3.5" style={currentColor ? { color: currentColor } : undefined} />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" sideOffset={4} className="min-w-36">
          {COLOR_PRESETS.map((preset) => (
            <DropdownMenuItem
              key={preset.label}
              onClick={() => setColor(preset.value)}
            >
              <span
                className="size-3.5 shrink-0 rounded-full border border-border"
                style={
                  preset.value
                    ? { backgroundColor: preset.value }
                    : { background: "linear-gradient(135deg, #000 50%, #fff 50%)" }
                }
              />
              <span className="text-sm">{preset.label}</span>
            </DropdownMenuItem>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>

      <ToolbarSeparator />

      {/* ---- Group 4: Lists ---- */}
      <ToolbarButton
        title="Bullet list"
        active={editor.isActive("bulletList")}
        onClick={() => editor.chain().focus().toggleBulletList().run()}
      >
        <List className="size-3.5" />
      </ToolbarButton>
      <ToolbarButton
        title="Numbered list"
        active={editor.isActive("orderedList")}
        onClick={() => editor.chain().focus().toggleOrderedList().run()}
      >
        <ListOrdered className="size-3.5" />
      </ToolbarButton>
      <ToolbarButton
        title="Checklist"
        active={editor.isActive("taskList")}
        onClick={() => editor.chain().focus().toggleTaskList().run()}
      >
        <ListChecks className="size-3.5" />
      </ToolbarButton>

      <ToolbarSeparator />

      {/* ---- Group 5: Blocks ---- */}
      <ToolbarButton
        title="Blockquote"
        active={editor.isActive("blockquote")}
        onClick={() => editor.chain().focus().toggleBlockquote().run()}
      >
        <Quote className="size-3.5" />
      </ToolbarButton>
      <ToolbarButton
        title="Horizontal rule"
        onClick={() => editor.chain().focus().setHorizontalRule().run()}
      >
        <Minus className="size-3.5" />
      </ToolbarButton>

      <ToolbarSeparator />

      {/* ---- Group 6: Link ---- */}
      <Popover open={linkPopoverOpen} onOpenChange={handleLinkPopoverOpen}>
        <PopoverTrigger
          render={
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              title="Link"
              aria-label="Link"
              className={cn(
                editor.isActive("link") && "bg-accent text-foreground"
              )}
            />
          }
        >
          <Link className="size-3.5" />
        </PopoverTrigger>
        <PopoverContent align="start" sideOffset={4} className="w-72">
          <div className="flex flex-col gap-2">
            <label className="text-xs font-medium text-muted-foreground">
              URL
            </label>
            <Input
              value={linkUrl}
              onChange={(e) => setLinkUrl(e.target.value)}
              placeholder="https://example.com"
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  handleSetLink();
                }
              }}
            />
            <div className="flex items-center gap-2">
              <Button size="sm" onClick={handleSetLink}>
                Set link
              </Button>
              {editor.isActive("link") && (
                <Button size="sm" variant="ghost" onClick={handleUnlink}>
                  <Unlink className="size-3.5" />
                  Unlink
                </Button>
              )}
            </div>
          </div>
        </PopoverContent>
      </Popover>

      <ToolbarSeparator />

      {/* ---- Group 7: Image & File Attachments ---- */}
      {(onImageUpload || onFileUpload) && (
        <>
          {onImageUpload && (
            <ToolbarButton title="Insert image" onClick={onImageUpload}>
              <ImageIcon className="size-3.5" />
            </ToolbarButton>
          )}
          {onFileUpload && (
            <ToolbarButton title="Attach file" onClick={onFileUpload}>
              <Paperclip className="size-3.5" />
            </ToolbarButton>
          )}
          <ToolbarSeparator />
        </>
      )}

      {/* ---- Group 8: Table ---- */}
      <ToolbarButton
        title="Insert table"
        onClick={() =>
          editor
            .chain()
            .focus()
            .insertTable({ rows: 3, cols: 3, withHeaderRow: true })
            .run()
        }
      >
        <TableIcon className="size-3.5" />
      </ToolbarButton>

      <ToolbarSeparator />

      {/* ---- Group 9: Code block ---- */}
      <ToolbarButton
        title="Code block"
        active={editor.isActive("codeBlock")}
        onClick={() => editor.chain().focus().toggleCodeBlock().run()}
      >
        <CodeSquare className="size-3.5" />
      </ToolbarButton>

      <ToolbarSeparator />

      {/* ---- Group 10: @Mention ---- */}
      <ToolbarButton
        title="Mention someone"
        onClick={() => editor.chain().focus().insertContent("@").run()}
      >
        <AtSign className="size-3.5" />
      </ToolbarButton>

      <ToolbarSeparator />

      {/* ---- Group 11: Emoji ---- */}
      <DropdownMenu open={emojiOpen} onOpenChange={setEmojiOpen}>
        <DropdownMenuTrigger
          render={
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              title="Insert emoji"
              aria-label="Insert emoji"
            />
          }
        >
          <SmileIcon className="size-3.5" />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" sideOffset={4} className="w-64 p-2">
          <div className="grid grid-cols-8 gap-1">
            {EMOJI_SET.map((emoji) => (
              <button
                key={emoji}
                type="button"
                className="inline-flex size-7 items-center justify-center rounded-md text-base hover:bg-accent"
                onClick={() => editor.chain().focus().insertContent(emoji).run()}
              >
                {emoji}
              </button>
            ))}
          </div>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
}
