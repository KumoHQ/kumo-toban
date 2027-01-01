# Optional integration with Matt Pocock's skills

Use this when the user wants their existing engineering skills to use Toban. Keep the installed skills untouched. Check the repository's existing tracker, triage and domain instructions first. If replacing an active tracker would change another workflow, ask which work should use Toban. Keep both routes explicit.

## Tracker

Adapt the following to the selected board in `docs/agents/issue-tracker.md` and point the repo's existing agent instructions to it. Keep Git hosting and pull request conventions separate.

- Read `docs/agents/toban.md` to select a board. Resolve the workspace and team through Toban MCP. Include `workspace_id` wherever supported.
- Read a ticket with `get_issue_context`. For a backlog use `list_issues` by project or team. Check `projectId` and `teamId` locally and exclude `isArchived` rows. `search_issues` matches titles.
- Publish a spec as a story. Publish implementation tickets with `create_issue`, using the spec's document ID for `parent_issue_id`. Include the applicable project and milestone. Use plain text or escaped HTML for descriptions.
- For wayfinding, keep a map issue with child questions. Set an explicit planning `status` from `get_team` or keep a draft if no such state exists. Find children by matching `parentIssueId` to the map's document ID. Check both `blocked_by` relationships and “Blocked by” lines. Write new blockers as text with issue identifiers. Hidden links are omitted. If visibility is uncertain, confirm prerequisites with someone who has full access before selecting a question.
- Coordinate competing claims first. `update_issue` cannot grant exclusive access. Refresh the issue, check the role and state, change only authorized fields and verify. Never replace another person's assignment. Use `add_comment` for the answer and record the decision on the map. Follow each team's own completion rules.
- Check for existing issues and comments before retrying. If a write is unavailable, return the draft and the remaining step.

## Triage and domain

Use `list_labels` to map `needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human` and `wontfix` to existing team or workspace vocabulary in `docs/agents/triage-labels.md`. Mark missing equivalents as unmapped. Keep unrelated labels when replacing `label_ids`.

Keep existing glossary and decision-record conventions. If they need documenting, point `docs/agents/domain.md` to the actual glossary and decision directories. Preserve existing filenames.
