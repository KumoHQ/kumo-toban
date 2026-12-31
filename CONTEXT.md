# Context

Glossary of domain terms. Implementation lives elsewhere — this is language only.

## Project management

- **Team** — a group that owns a workflow: its own ordered Workflow states. An issue belongs to exactly one Team at a time and moves between Teams as it passes from one discipline to the next (Product → Design → Dev → QA).
- **Workflow state** — one stage in a Team's workflow (e.g. QA's "In Internal Testing"). Named per Team, so two Teams' states rarely match; each is of a kind: not started, started, completed or cancelled. A state can name the Role that has an issue while it is there. _Avoid:_ column (that is how a Board shows it).
- **Role** — one of the four people slots on an issue: Product lead, Designer, Developer, QA. Each holds at most one person. "My issues" are the issues where you hold any Role. _Avoid:_ assignee (the old single-person field, kept only for compatibility).
- **Who has it** — the one person an issue is waiting for now: whoever holds the Role its Workflow state names. If nobody holds that Role, the Product lead has it; if the state names no Role, nobody does. Worked out from the state and the Roles, never stored on the issue. Moving an issue to a state that gives it to someone else is a **handover**, and that person is told even if they don't follow the issue. _Avoid:_ assignee, owner.
- **Follower** — a person notified about an issue's comments and status changes. You start following an issue when you create it, take a Role on it, comment on it or are mentioned in it, and you can unfollow it. _Avoid:_ subscriber, watcher.
- **Project** — a body of work in a Workspace (e.g. a product module) whose issues can sit in several Teams. It has no workflow of its own.
- **Board** — one Team's issues laid out in columns, one per Workflow state of that Team. A **Project board** is the same, narrowed to one Project's issues; a Project spanning Teams shows one Team's board at a time. _Avoid:_ kanban, workspace board (there is none).
