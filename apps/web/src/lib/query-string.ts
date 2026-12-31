/**
 * Changes the named params in the address and leaves the others; null removes one.
 * Not `router.replace`: the pages read their params in the browser, so asking the server for the
 * page again gains nothing, and with a param given twice Next can answer it with a full page load.
 */
export function updateQuery(updates: Record<string, string | string[] | null>) {
  const params = new URLSearchParams(window.location.search);
  for (const [key, value] of Object.entries(updates)) {
    params.delete(key);
    if (Array.isArray(value)) for (const v of value) params.append(key, v);
    else if (value !== null) params.set(key, value);
  }
  const query = params.toString();
  window.history.replaceState(null, "", window.location.pathname + (query && `?${query}`));
}
