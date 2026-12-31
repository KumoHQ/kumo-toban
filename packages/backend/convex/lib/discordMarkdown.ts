/**
 * Comment HTML (Tiptap, or marked output from MCP markdown) → Discord markdown,
 * for notifications. Pure — `bun`-testable.
 *
 * shortcut: regex passes, not a parser — nested lists flatten to one level and
 * an <ol> inside an <ol> numbers oddly. Swap in a real HTML parser if comments
 * start needing that.
 */

const NAMED_ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };

export function decodeEntities(text: string): string {
  return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (match, entity: string) => {
    if (entity[0] !== "#") return NAMED_ENTITIES[entity.toLowerCase()] ?? match;
    const hex = entity[1] === "x" || entity[1] === "X";
    try {
      return String.fromCodePoint(parseInt(entity.slice(hex ? 2 : 1), hex ? 16 : 10));
    } catch {
      return match;
    }
  });
}

/** Text without its tags, one that is cut off at the end included. */
export const stripTags = (html: string) => html.replace(/<[^>]*(>|$)/g, "");

export function htmlToDiscordMarkdown(html: string): string {
  // Code blocks first, parked so no later pass touches their contents.
  const codeBlocks: string[] = [];
  let s = html.replace(/<pre[^>]*>([\s\S]*?)<\/pre>/gi, (_, inner: string) => {
    codeBlocks.push("```\n" + decodeEntities(stripTags(inner)).replace(/\n+$/, "") + "\n```");
    return `\n\n\u0000${codeBlocks.length - 1}\u0000\n\n`;
  });

  // Lists: a <p> inside an <li> is just the item's text.
  s = s
    .replace(/<li([^>]*)>\s*<p[^>]*>/gi, "<li$1>")
    .replace(/<\/p>\s*<\/li>/gi, "</li>")
    .replace(/<ol[^>]*>([\s\S]*?)<\/ol>/gi, (_, inner: string) => {
      let n = 0;
      return "\n" + inner.replace(/<li[^>]*>/gi, () => `\n${++n}. `) + "\n\n";
    })
    .replace(/<li[^>]*>/gi, "\n- ")
    .replace(/<\/li>/gi, "")
    .replace(/<ul[^>]*>/gi, "\n")
    .replace(/<\/ul>/gi, "\n\n");

  // Blocks → line breaks. Discord renders #, ## and ### only.
  s = s
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<h([1-6])[^>]*>/gi, (_, level: string) => "\n\n" + "#".repeat(Math.min(Number(level), 3)) + " ")
    .replace(/<\/(h[1-6]|p|div|blockquote)>/gi, "\n\n");

  // Inline marks and links.
  s = s
    .replace(/<\/?(strong|b)\b[^>]*>/gi, "**")
    .replace(/<\/?(em|i)\b[^>]*>/gi, "*")
    .replace(/<\/?(s|del|strike)\b[^>]*>/gi, "~~")
    .replace(/<\/?code\b[^>]*>/gi, "`")
    .replace(/<a\b[^>]*href="([^"]*)"[^>]*>([\s\S]*?)<\/a>/gi, (_, href: string, text: string) => {
      const label = stripTags(text);
      // Discord only masks http(s) links; an autolinked URL or email stays plain.
      return label === href || !/^https?:/i.test(href) ? label : `[${label}](${href})`;
    });

  s = decodeEntities(stripTags(s)).replace(/\u0000(\d+)\u0000/g, (_, i: string) => codeBlocks[Number(i)]!);
  return s
    .split("\n")
    .map((line) => line.trimEnd())
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}
