const HERE = "https://here.invalid";

/** `value` if it leads to a page of this app, else null. A browser also reads "//x.com" and "/\x.com" as another site. */
export function safePath(value: string | null): string | null {
  if (!value?.startsWith("/") || !URL.canParse(value, HERE)) return null;
  const { origin, pathname, search, hash } = new URL(value, HERE);
  // Checked again after "/." and "/.." are worked out, as what they leave can start with "//" too.
  return origin === HERE && !pathname.startsWith("//") ? pathname + search + hash : null;
}
