import {
  type CustomBlockRenderer,
  type CustomTextualRenderer,
  defaultSystemFonts,
  isDomElement,
  isDomText,
  type MixedStyleRecord,
  type Node,
  type NodeWithChildren,
  RenderHTMLConfigProvider,
  RenderHTMLSource,
  TRenderEngineProvider,
} from "@native-html/render";
import { Image } from "expo-image";
import { router } from "expo-router";
import { SymbolView } from "expo-symbols";
import { createContext, use, useState, type ReactNode } from "react";
import { Pressable, StyleSheet, View } from "react-native";

import { CheckBox } from "@/components/issue/sections";
import { fonts, Text } from "@/components/text";
import { type Palette, useColors } from "@/lib/colors";
import { isWebUrl, openLink } from "@/lib/links";

/** The issue being shown: where its web page is, and whose members a mention names. */
export const RichTextContext = createContext<{ webUrl: string | null; workspaceId: string } | null>(null);

/** "@Name": opens the person sheet. */
const SpanRenderer: CustomTextualRenderer = function SpanRenderer({ TDefaultRenderer, ...props }) {
  const context = use(RichTextContext);
  const colors = useColors();
  const { attributes } = props.tnode;
  if (attributes["data-type"] !== "mention") return <TDefaultRenderer {...props} />;
  const name = attributes["data-label"] ?? "";
  const open = () =>
    router.push({ pathname: "/person", params: { id: attributes["data-id"], name, workspaceId: context?.workspaceId } });
  return (
    <TDefaultRenderer
      {...props}
      style={[props.style, { color: colors.sky, fontFamily: fonts.medium }]}
      onPress={open}
      textProps={{ ...props.textProps, accessibilityRole: "link", accessibilityLabel: `@${name}` }}
    />
  );
};

/** Links open through renderersProps.a; a file chip also reads as a file. */
const LinkRenderer: CustomTextualRenderer = function LinkRenderer({ InternalRenderer, ...props }) {
  const colors = useColors();
  const { attributes } = props.tnode;
  if (attributes["data-type"] !== "file-attachment") return <InternalRenderer {...props} />;
  return (
    <InternalRenderer
      {...props}
      style={{ ...props.style, backgroundColor: colors.sunken }}
      textProps={{ ...props.textProps, accessibilityRole: "link", accessibilityLabel: `File ${attributes["data-file-name"] ?? ""}` }}
    />
  );
};

/** A video is a poster tile; the one full-screen player opens on tap. */
const DivRenderer: CustomBlockRenderer = function DivRenderer({ TDefaultRenderer, ...props }) {
  const { tnode } = props;
  if (tnode.attributes["data-type"] !== "video-attachment") return <TDefaultRenderer {...props} />;
  const uri = tnode.attributes.src;
  if (!isWebUrl(uri)) return null;
  const name = tnode.attributes["data-file-name"] ?? "Video";
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Play video ${name}`}
      onPress={() => router.push({ pathname: "/video", params: { uri } })}
      style={styles.video}
    >
      <SymbolView name={{ ios: "play.circle.fill", android: "play_circle" }} size={44} tintColor="white" />
      <Text variant="small" color="white" numberOfLines={1}>
        {name}
      </Text>
    </Pressable>
  );
};

/** expo-image at the picture's own shape; tap to zoom. */
const ImageRenderer: CustomBlockRenderer = function ImageRenderer({ tnode }) {
  const [aspectRatio, setAspectRatio] = useState(4 / 3);
  const uri = tnode.attributes.src;
  if (!isWebUrl(uri)) return null;
  const alt = tnode.attributes.alt ?? "";
  return (
    <Pressable
      accessibilityRole="imagebutton"
      accessibilityLabel={alt ? `Image ${alt}` : "Image"}
      onPress={() => router.push({ pathname: "/image", params: { uri, alt } })}
      style={styles.imageBox}
    >
      <Image
        source={{ uri }}
        contentFit="contain"
        style={[styles.image, { aspectRatio }]}
        onLoad={({ source }) => source.height && setAspectRatio(source.width / source.height)}
      />
    </Pressable>
  );
};

const ListRenderer: CustomBlockRenderer = function ListRenderer({ InternalRenderer, ...props }) {
  // A task list (Tiptap's, or markdown's once ignoreDomNode has marked it) draws checkboxes instead of bullets.
  const { TDefaultRenderer, tnode } = props;
  const tasks = tnode.attributes["data-type"] === "taskList" || tnode.children.some((item) => item.attributes["data-checked"] !== undefined);
  return tasks ? <TDefaultRenderer {...props} /> : <InternalRenderer {...props} />;
};

/** A task item: a read-only checkbox, then its text. */
const ListItemRenderer: CustomBlockRenderer = function ListItemRenderer({ TDefaultRenderer, ...props }) {
  const checked = props.tnode.attributes["data-checked"];
  if (checked === undefined) return <TDefaultRenderer {...props} />;
  const done = checked === "true";
  return (
    <View accessible accessibilityRole="checkbox" accessibilityState={{ checked: done, disabled: true }} style={styles.task}>
      <CheckBox checked={done} />
      <View style={styles.taskText}>
        <TDefaultRenderer {...props} />
      </View>
    </View>
  );
};

/** What the phone can't draw (tables) links to the issue's web page instead. */
function OpenOnWeb() {
  const colors = useColors();
  const context = use(RichTextContext);
  if (!context?.webUrl) return null;
  const { webUrl } = context;
  return (
    <Pressable accessibilityRole="link" accessibilityLabel="Open table on web" onPress={() => openLink(webUrl)} style={styles.web}>
      <SymbolView name={{ ios: "tablecells", android: "table_chart" }} size={16} tintColor={colors.sky} />
      <Text variant="uiMedium" color="sky">Open on web</Text>
    </Pressable>
  );
}

const renderers = {
  span: SpanRenderer,
  a: LinkRenderer,
  div: DivRenderer,
  img: ImageRenderer,
  ul: ListRenderer,
  li: ListItemRenderer,
  table: OpenOnWeb,
};

/** Links open only over http(s), in the in-app browser. */
const renderersProps = { a: { onPress: (_: unknown, href: string) => openLink(href) } };

/** Onest has one file a weight and none in italics, so bold is a family and italics are slanted by the phone. */
function stylesFor(colors: Palette) {
  const heading = { fontFamily: fonts.semibold, fontWeight: "normal", marginTop: 12, marginBottom: 6 } as const;
  const bold = { fontFamily: fonts.semibold, fontWeight: "normal" } as const;
  const tagsStyles: MixedStyleRecord = {
    p: { marginTop: 0, marginBottom: 8 },
    h1: { ...heading, fontSize: 20, lineHeight: 26 },
    h2: { ...heading, fontSize: 18, lineHeight: 24 },
    h3: { ...heading, fontSize: 16, lineHeight: 22 },
    strong: bold,
    b: bold,
    a: { color: colors.sky, textDecorationLine: "none" },
    pre: { backgroundColor: colors.sunken, padding: 12, borderRadius: 10 },
    code: { backgroundColor: colors.sunken, fontSize: 14 },
    blockquote: { marginLeft: 0, marginRight: 0, paddingLeft: 12, borderLeftWidth: 3, borderLeftColor: colors.line, color: colors.text2 },
  };
  return { baseStyle: { color: colors.text, fontFamily: fonts.regular, fontSize: 16, lineHeight: 24 }, tagsStyles };
}
// Tiptap's task-item checkbox markup and the raw <video> inside a video tile: drawn by the renderers above.
/** The renderer drops a font family it isn't told about. */
const systemFonts = [...defaultSystemFonts, ...Object.values(fonts)];
const ignoredDomTags = ["label", "video"];

/**
 * Drops every <input>. Markdown task items, which MCP and the API store through marked, are
 * `<li><input type="checkbox" checked> …`: their item gets Tiptap's `data-checked` first, so the
 * same renderer draws them. (`ignoredDomTags` would skip this hook, so inputs aren't listed there.)
 */
function ignoreDomNode(node: Node, parent: NodeWithChildren) {
  if (!isDomElement(node) || node.name !== "input") return false;
  if (
    node.attribs.type === "checkbox" &&
    isDomElement(parent) &&
    parent.name === "li" &&
    parent.children.every((child) => isDomText(child) && !child.data.trim())
  ) {
    parent.attribs["data-checked"] = String("checked" in node.attribs);
  }
  return true;
}

/** One engine and renderer config for every description and comment. Mounted once, at the root. */
export function RichTextProvider({ children }: { children: ReactNode }) {
  const { baseStyle, tagsStyles } = stylesFor(useColors());
  return (
    <TRenderEngineProvider systemFonts={systemFonts} baseStyle={baseStyle} tagsStyles={tagsStyles} ignoredDomTags={ignoredDomTags} ignoreDomNode={ignoreDomNode}>
      <RenderHTMLConfigProvider renderers={renderers} renderersProps={renderersProps} enableExperimentalMarginCollapsing>
        {children}
      </RenderHTMLConfigProvider>
    </TRenderEngineProvider>
  );
}

/** Stored Tiptap HTML, drawn natively. No content runs JavaScript. */
export function RichText({ html, width }: { html: string; width: number }) {
  return <RenderHTMLSource source={{ html }} contentWidth={width} />;
}

const styles = StyleSheet.create({
  video: {
    height: 160,
    marginVertical: 6,
    borderRadius: 12,
    backgroundColor: "black",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    paddingHorizontal: 16,
  },
  imageBox: { marginVertical: 6 },
  image: { width: "100%", maxHeight: 400, borderRadius: 12 },
  task: { flexDirection: "row", gap: 8, alignItems: "flex-start" },
  taskText: { flex: 1 },
  web: { flexDirection: "row", alignItems: "center", gap: 6, minHeight: 44 },
});
