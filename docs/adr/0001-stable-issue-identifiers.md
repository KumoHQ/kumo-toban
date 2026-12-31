# Issue Identifiers are frozen at creation and prefixed per workspace

Issue Identifiers used to be derived from the team (`QA-13`) and were reassigned
whenever an issue moved teams, so the name people had already pasted into
chat, git branches and PR titles stopped resolving. Newly created issues are
now named from a globally unique Workspace Prefix and a per-workspace sequence
(`ACME-142`), and every Issue Identifier — new and existing — is frozen for the
life of the issue.

## Considered options

**Freeze the whole legacy string and keep team prefixes.** Cheapest, but leaves
every identifier permanently naming a team the issue may have left, with no
path to global uniqueness.

**Keep the number, let the prefix follow the team** (`QA-13` → `PROD-13`).
Rejected: the identifier still changes on a move, which is the actual problem,
and it collides the moment the target team already has that number.

**Renumber existing issues into the new scheme.** Rejected: it would change
every live identifier at once, breaking exactly the chat history, branches
and bookmarks this decision exists to protect.

## Consequences

Existing issues keep their Legacy Identifiers, so two shapes coexist. The legacy
shape decays as new issues take over, but never disappears.

Global uniqueness holds for new identifiers only. Legacy identifiers like
`DEV-13` remain ambiguous across all workspaces that have a DEV team —
freezing them is precisely what preserves that ambiguity — so resolving a legacy
identifier still needs workspace context.

A Workspace Prefix cannot be changed once the workspace has an issue, with no
override. Published identifiers are the reason: a rename silently invalidates
chat history and git branches. A workspace whose name is later corrected
keeps the prefix it was given.

Team Identifiers matching a Workspace Prefix would collide with that workspace's
own legacy identifiers, so the values already in use as team codes are not
available as prefixes.

The team can no longer be read off an identifier. Surfaces that list issues
across teams have to show it separately.
