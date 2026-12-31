/** The issue on screen, if any: its pushes don't banner while it's there. */
let shown: string | undefined;

/** The issue screen calls this on focus; it returns the cleanup for its blur. */
export function showingIssue(issueId: string) {
  shown = issueId;
  return () => {
    // Another issue may have come into view first.
    if (shown === issueId) shown = undefined;
  };
}

export function issueOnScreen() {
  return shown;
}
