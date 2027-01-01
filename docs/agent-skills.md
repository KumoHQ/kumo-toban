# Use Kumo Toban with your AI agent

A card can carry a feature from the first product decision to a verified release. A designer can start the spec, a developer can build from it and a tester can pick up the same acceptance criteria in a fresh session.

The skills are [Agent Skills](https://agentskills.io/specification) instructions. Your agent runs them. Toban's MCP server gives it access to your board. You can use one skill on its own or combine several. There is no worker to deploy and no model key to add to Toban for these skills.

## Try a read-only standup

For a guided setup, open **Settings → AI agents** in your workspace. Choose your client, follow the connection and installation steps, then copy the standup prompt for your project. You can also set up manually.

[Connect your agent to Toban](mcp-setup.md). For a first run, use a workspace key with `issues:read`, `teams:read`, `projects:read`, `labels:read` and `members:read`. Ask the agent to list the visible workspaces. If yours is missing, check the connection and workspace before continuing.

Open the repository for the project you track in Toban. Use the [Skills CLI](https://github.com/vercel-labs/skills) to install the pack there. Choose the project scope and your agent when prompted.

```bash
npx skills@1.13.1 add KumoHQ/kumo-toban --skill "toban-*"
```

You can select just one skill and target an agent directly. For example, use `-a codex`, `-a claude-code` or `-a cursor`.

```bash
npx skills@1.13.1 add KumoHQ/kumo-toban --skill toban-standup -a codex
```

For a manual install, copy each desired folder from [skills](../skills) into your agent's project skills directory. Include the entire folder so setup can read its templates. Start a fresh session if the agent hasn't picked up the skills.

Ask for a standup. Replace the sample names with your own. In Codex, try `$toban-standup`. In Claude Code, try `/toban-standup`. You can also ask by name.

> Use toban-standup for the Reports project in the demo workspace. Which decisions are waiting on me, and what can the team start today?

The response should identify the cards, the person each is waiting for and the next action. A person can hold several roles. The current workflow state determines whose turn it is. The standup leaves your board untouched.

## Teach the agent your workflow

> Use toban-setup for Reports. Preview the board guide, including how we test changes and when a card counts as done.

When you're ready, ask it to save the guide. Setup reads your actual teams, roles and states and writes [a small board guide](../skills/toban-setup/references/board.md) to `docs/agents/toban.md` in **your project**. Review the file before sharing it. A team can use its own state names, work in multiple repos and require manual releases. Refresh the guide when those conventions change.

## Choose a skill

| Skill | Example request |
| --- | --- |
| [toban-setup](../skills/toban-setup/SKILL.md) | “Set up this repo for the Reports board. Save our testing and handoff rules.” |
| [toban-wayfinder](../skills/toban-wayfinder/SKILL.md) | “We want scheduled reports. Which decisions do we need to make first?” |
| [toban-spec](../skills/toban-spec/SKILL.md) | “Draft a spec from our decisions. Include who can export a report.” |
| [toban-to-cards](../skills/toban-to-cards/SKILL.md) | “Split the spec into releasable milestones. Show the cards and dependencies before publishing.” |
| [toban-triage](../skills/toban-triage/SKILL.md) | “Group incoming issues by what can start, what needs a decision and what looks duplicated.” |
| [toban-build](../skills/toban-build/SKILL.md) | “Build DEMO-12, open a PR and put the proof on the card. Stop at review.” |
| [toban-qa](../skills/toban-qa/SKILL.md) | “Run DEMO-12 on staging as a viewer and an editor. Post each result with evidence.” |
| [toban-qa-fix](../skills/toban-qa-fix/SKILL.md) | “Reproduce the failure in AC2, fix it locally and prepare a retest.” |
| [toban-ship](../skills/toban-ship/SKILL.md) | “Check whether DEMO-12 can ship to production. Dry run only.” |
| [toban-standup](../skills/toban-standup/SKILL.md) | “What needs my attention in the current cycle?” |
| [toban-handoff](../skills/toban-handoff/SKILL.md) | “Give the next developer the decisions, branch, evidence and first remaining step.” |
| [toban-sync](../skills/toban-sync/SKILL.md) | “Compare the board with merged PRs, deployment records and QA. Show proposed corrections.” |

## From a draft to a release

Start with a draft. When the breakdown looks right, ask **toban-to-cards** to publish it to a named project. It reuses matching work, creates sub-issues under the spec and records dependencies in a “Blocked by” line. MCP can read existing issue relations. New dependency links currently need to be added in the app.

Ask **toban-build** to pick the next eligible card. It checks both kinds of dependency. For a bounded batch, specify a limit, such as “up to three cards, one at a time”. If you ask for a PR, the agent stops at review. With board access it can attach the PR and evidence to the card. For local captures, see [attaching files](mcp-setup.md#attaching-screenshots-and-files).

Use **toban-qa** on a build containing the change. If a case fails, **toban-qa-fix** keeps the case ID and records what to retest. Run **toban-qa** again on the fixed build. For example, a missing build is a blocked test. A verified failure on the right build is a bug to investigate.

**toban-ship** starts with a readiness check. Explicitly name the environment and actions you authorize to proceed further. **toban-sync** can later check what actually shipped. Both distinguish merge, deployment and QA. A draft or dry run is read-only.

## Access and limits

- Add `issues:write` for cards, comments, status changes and attachments. Creating projects or milestones also needs `projects:write` and the appropriate workspace role. A key cannot exceed its owner's permissions. OAuth inherits the approving user's permissions in workspaces where they are a member.
- A private blocker can be invisible to the agent. If access is limited, have someone with full visibility confirm readiness. When running multiple agents, assign separate cards up front. Updating a card cannot lock it against another worker.
- Your agent needs separate tools and permissions for repositories, browser or device tests, PRs and deployment records. If a tool is missing, expect a draft, a manual step or an explicit gap in verification.
- Skills guide the agent's behavior. Use scoped credentials and repository protections to enforce permissions. Review evidence before sharing. Moving a card can notify whoever has it next.

## Acknowledgements

Thanks to [Matt Pocock](https://github.com/mattpocock/skills) for his work on interviewing, wayfinding, specifications, small testable tickets and review. These Toban workflows were written for the public MCP server and can run independently of [his MIT-licensed skills](https://github.com/mattpocock/skills/blob/main/LICENSE).

Already use Matt's skills? Ask **toban-setup** to [configure Toban as their issue tracker](../skills/toban-setup/references/matt-pocock.md). It can map your triage vocabulary and project documentation while keeping your installed skills intact.
