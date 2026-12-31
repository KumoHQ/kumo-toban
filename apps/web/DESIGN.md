---
name: Kumo Toban
description: Dense, keyboard-driven project management where every issue shows who has it now.
colors:
  chrome: "#E4ECF1"
  surface: "#FFFFFF"
  sunken: "#F2F6F8"
  raised: "#FFFFFF"
  hover: "#EAF0F4"
  selected: "#FFF4CC"
  text: "#14222B"
  text-2: "#465864"
  text-3: "#576974"
  line: "#D8E1E7"
  control: "#748692"
  sun: "#FFC629"
  on-sun: "#14222B"
  sun-ink: "#7A5600"
  sky: "#186599"
  violet: "#7549BE"
  green: "#1C7849"
  orange: "#AE4A08"
  red: "#BC2C38"
typography:
  issue-title:
    fontFamily: "Onest, ui-sans-serif, system-ui, sans-serif"
    fontSize: "24px"
    fontWeight: 600
    lineHeight: "31px"
    letterSpacing: "-0.015em"
  page-title:
    fontFamily: "Onest, ui-sans-serif, system-ui, sans-serif"
    fontSize: "18px"
    fontWeight: 600
    lineHeight: "24px"
    letterSpacing: "-0.01em"
  body:
    fontFamily: "Onest, ui-sans-serif, system-ui, sans-serif"
    fontSize: "14px"
    fontWeight: 400
    lineHeight: "22px"
  ui:
    fontFamily: "Onest, ui-sans-serif, system-ui, sans-serif"
    fontSize: "13px"
    fontWeight: 400
    lineHeight: "18px"
  small:
    fontFamily: "Onest, ui-sans-serif, system-ui, sans-serif"
    fontSize: "12px"
    fontWeight: 400
    lineHeight: "16px"
  code:
    fontFamily: "Geist Mono, ui-monospace, monospace"
    fontSize: "12.5px"
    fontWeight: 400
    lineHeight: "20px"
rounded:
  small: "6px"
  control: "8px"
  card: "10px"
  dialog: "14px"
components:
  button-primary:
    backgroundColor: "{colors.sun}"
    textColor: "{colors.on-sun}"
    rounded: "{rounded.small}"
    height: "28px"
    typography: "{typography.ui}"
  button-secondary:
    backgroundColor: "{colors.raised}"
    textColor: "{colors.text}"
    rounded: "{rounded.small}"
    height: "28px"
    typography: "{typography.ui}"
  button-ghost:
    backgroundColor: "transparent"
    textColor: "{colors.text-2}"
    rounded: "{rounded.small}"
    height: "28px"
    typography: "{typography.ui}"
  issue-row:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.text}"
    height: "36px"
    typography: "{typography.ui}"
  issue-row-focused:
    backgroundColor: "{colors.hover}"
  issue-row-selected:
    backgroundColor: "{colors.selected}"
---

# Design System: Kumo Toban

> **Partly built.** Colours, type, corners, shadows, the crew strip, the marks, the sidebar, the issue list with its tabs and cycle strip, the board, the issue page and its activity, My issues, the Inbox, projects, cycles, New issue, the command palette, the dashboard, settings, workspace setup, a team without issues, search, analytics, documents, AI chat, and the pages before a workspace (sign-in, invitations and upload links) are in the code. What is left is under **Not built yet** at the end.

## Overview

The product is Kumo Toban, and Kumo for short inside the app. Kumo means cloud, and tōban is the person whose turn it is. The logo is the phone app's icon, an ink cloud on yellow, drawn by `Logo` in `src/components/brand/logo.tsx`; it is the same in both themes and is the only place yellow doesn't mean "now". The visual language comes from weather charts: pale sky around the edges, white where the work is, and marks that can be read at a glance.

One idea drives every screen. An issue has a lead, a designer, a developer and a tester, and **the interface always shows which of them has it now**. Most tools show one assignee, so nobody can see who the work is waiting for.

The register stays compact. People live in these screens all day, so information per screen and scan speed come before expression.

## Colors

The values live in `src/tokens.css`, which is edited by hand. Fonts are loaded in `src/app/layout.tsx`, and corners are set in `src/index.css`.

| Token | Light | Dark | CSS variable | Use |
|---|---|---|---|---|
| chrome | `#E4ECF1` | `#0D1419` | `--sidebar` | Sidebar |
| surface | `#FFFFFF` | `#131C22` | `--background` | Pages, rows |
| sunken | `#F2F6F8` | `#18232A` | `--muted` | Group headers, board columns |
| raised | `#FFFFFF` | `#1E2B33` | `--card` | Cards, menus, dialogs |
| hover | `#EAF0F4` | `#22303A` | `--accent` | Hover and keyboard focus on rows |
| selected | `#FFF4CC` | `#3B3216` | `--selected` | Current selection |
| selected, hovered | `#FFECAB` | `#352D13` | `--selected-hovered` | Hover on a selected row |
| text | `#14222B` | `#E7EEF2` | `--foreground` | Titles, values |
| text-2 | `#465864` | `#A9B8C2` | `--muted-foreground` | Labels, secondary text |
| text-3 | `#576974` | `#8C9DA8` | `--foreground-subtlest` | Counts, times |
| line | `#D8E1E7` | `#273640` | `--border` | Dividers |
| control | `#748692` | `#667A87` | `--input` | Borders of inputs and checkboxes |
| sun | `#FFC629` | `#FFC629` | `--primary` | What is happening now |
| on-sun | `#14222B` | `#14222B` | `--primary-foreground` | Text and icons on sun |
| sun-ink | `#7A5600` | `#FFD565` | not in the code yet | Text that carries the yellow meaning |
| sky | `#186599` | `#74BBF0` | `--link`, `--information` | Links, in progress, unread, charts |
| violet | `#7549BE` | `#BBA1F2` | `--discovery` | In design |
| green | `#1C7849` | `#66CE94` | `--success` | Done, passed |
| orange | `#AE4A08` | `#F5A062` | `--warning` | In QA |
| red | `#BC2C38` | `#F68B92` | `--destructive` | Overdue, failed, Urgent, destructive |

Text and status colours measure at least 4.5:1 on every surface above, in both themes.

**Yellow means now.** Sun marks the one main action on a page, today, the current selection, and whoever has the issue. Nothing else is yellow but the logo.

**People have a colour each, but only while they have the issue.** `--avatar-0` to `--avatar-6` are solid fills with white initials, the same in both themes. Everyone else is quiet grey.

**Yellow is never text.** Sun on white cannot be read. Links use `sky`. Text that must carry the yellow meaning uses `sun-ink`.

**No colour carries meaning alone.** Blue and violet are hard to tell apart for some people, so every status also has its own shape and its name. Do not put those two side by side in a chart.

## Typography

Onest for everything, Geist Mono for code only. Issue IDs are Onest, not mono.

| Style | Size | Use |
|---|---|---|
| Issue title | 24 / 31, semibold | One per page |
| Page title | 18 / 24, semibold | Page headers |
| Body | 14 / 22 | Anything people read: descriptions, comments |
| UI | 13 / 18, regular, medium or semibold | Rows, fields, buttons |
| Small | 12 / 16 | Dates and notes |

Sentence case everywhere. No uppercase labels.

## Layout

- Sidebar 232px with 30px rows, page header 52px, group header 34px, issue row 36px.
- Sidebar order: Inbox and My issues, Teams, Workspace, Views. Search and New issue sit above them.
- A team is one sidebar entry. It opens in the view last used, List or Board, and its page has the switch.
- A team's issues have three tabs beside the team's name: Active, Backlog and All. Active opens first. It shows the work that is moving, with Backlog and Done folded below it, and it leaves Cancelled to All. On the board it has a column for each moving state, and Done. Filtering by status takes the tab's place.
- When a tab has nothing in it but another one does, the page says how many issues are under All and has a button to show them.
- The strip above a team's issues is the active cycle: its name, its bar, how much is done and how long is left. All of it is one link to the cycle. It goes away between cycles.
- Done and Cancelled columns on a board have the last changed first, and show ten. A button below shows the rest.
- My issues groups by whose turn it is: With you now, Coming to you, Passed on, With nobody, Finished. These headings are 44px on the page's own background, not grey bars. Finished starts folded.
- The strip above My issues shows today and the next four days, without empty weekend days. It goes away when nothing is due.
- The Inbox is two panes from 1024px: the list, 320 to 420px, and the issue. Below that the issue covers the list. Read items stay in place until the next visit.
- Opening an issue from a list docks it beside the list at 560px, so J and K keep working. The full page adds a 312px details column.
- An issue has one activity feed: what people said and what they changed, oldest first, with the comment box at the end. A comment has its writer's solid avatar. A change is one quiet line with a mark. A move between states says who got the issue: "Tomas handed this to Ines (In progress)". When there are more than six changes in a row, only the last three show, with a button for the rest. Comments only hides the changes, and is remembered.
- Projects are grouped by status, as a timeline or a list. A phone starts on the list. On the timeline, months and names stay in sight while it scrolls, today is a sun line, and milestones are diamonds under the bar.
- A project or a cycle has its tabs in the page header, beside its name, and opens on Overview. Its issues are the second tab, with the same list, board and filters as a team's.
- A project's overview reads down: the latest update, the milestones with the current one on `selected`, then what is left in that one. Its details are a 312px column on the right, and go under the update below 1024px.
- A cycle's overview answers three questions in order: how much is done and how long is left, who has what is still open, and what nobody has started. The last one is a column on the right, with a button that moves it to the next cycle.
- New issue is a 680px dialog, or 960px after Make larger. It reads down: title, description, a row of fields, the crew, then files. A title is all it needs, and Enter in the title creates the issue. Closing it keeps the text and files for next time.
- The command palette is 640px wide and keeps one height while the results change. With an issue open it starts with what can be done to that issue. Backspace on an empty box, or the issue's chip, searches everything.
- Search has its box in the page header, and the words are in the address. What it finds comes in groups that fold: Issues, Projects, Documents, Comments. Each starts with ten rows and has a button for the rest. An issue or a comment opens the issue beside the results. The last results stay up while the next ones load.
- Analytics is about the whole workspace; a cycle's own page is about that cycle. It reads down: how much is open and overdue, who has it, how long each role has an issue, how much each cycle finished, then the open issues by status and by priority. Issues in a state nobody has, like Backlog, are a line under the list of people, not a bar that dwarfs them. What is overdue is a column on the right, as in a cycle, and an issue there opens beside the page.
- Documents is one flat list: folders first, then files, newest first. A row says who added it and when. A file opens in Google Drive in a new tab. The page says that anyone who has a file's link can edit it.
- AI chat is two panes from 1024px, as the Inbox is: the reader's chats, and the open one or a new one. Below that the chat covers the list.
- Settings has its own 216px menu beside the page: Workspace, Teams, You. Each team is an entry, and its page has General, Workflow and Members as tabs in the page header. Below 1024px the menu is a page of its own, and every other page links back to it. People see only the entries they can change.
- The dashboard shows the issues of every workspace to the people who look after them all. It is a team's list and board with more in it: groups are teams, headed "Workspace · Team", and the filters add Workspace and Team. The board has one board for each team, below each other. What is folded in one view is folded in the other. An open issue uses its own workspace's people, labels and states.
- A settings page reads down: its title, one line that says what it is for, then a flat list between 1px lines with 48px rows. The title has the page's Primary beside it, which on a phone goes below the text. New and edit open a dialog. Edit and Delete are icon buttons at the end of the row.
- A setting that takes effect at once is a row with its name, a line that says what happens, and a Secondary button. A form has one Save changes, which is off until something changed.
- Taking something away asks first, and the question says what goes with it. Deleting a workspace also asks for its web address.
- Workflow settings is a table with one row for each state: its mark, its name, what it counts as, who has it, and how many issues are in it. Who has it is changed in the row; the rest is in the row's menu.
- Setting up a workspace is one form, 600px wide, beside a picture of the workspace that follows what is typed. Names come from the workspace's name until someone changes them. The picture goes away below 1024px.
- The pages before a workspace share one frame, `FrontDoor`: the logo and "Kumo", one thing to do in the middle of a 600px column, and a quiet last line with who is signed in. Sign-in and setup have a picture of the product beside it from 1024px. An invitation or an upload link has no picture, and says in plain words where the person is and what they can do there.
- A link that no longer works says why in its title (used, withdrawn, run out, does not exist) and what to ask for.
- A table has a 34px header on `muted` and 44px rows between 1px lines. The first cell is the row's name, in medium weight and as a link when the row opens. Amounts are on the right, in tabular figures. What a row can do is Ghost buttons in its last cell.
- A team without issues shows its states in order with who has each one, then the button for the first issue, then what else to do. The states go below each other when there are more than six, or on a narrow page.
- Filters, tabs, view options and the open issue are in the address, so a link shows the same thing. Change them with `updateQuery` from `src/lib/query-string.ts`.
- Wide data scrolls inside its own container. The page never scrolls sideways.
- Below 1280px the issue slides over the list instead of docking. The list is dimmed and out of reach until the issue is closed.
- At phone width a row keeps the priority, the status mark, the title, the due date and who has it. The comment count needs a wider list. The full page puts its details under the handoff strip.
- Messages appear at the bottom centre, clear of the buttons at the bottom right of the issue panel.

## Elevation & Depth

Pages are flat and separated by 1px lines. There are two shadows:

- **Card:** `0 1px 2px rgb(13 26 36 / 0.10)`, for board cards and the active side of a switch.
- **Overlay:** `0 2px 6px rgb(13 26 36 / 0.10), 0 16px 40px rgb(13 26 36 / 0.20)`, for menus, dialogs and the bulk action bar.

## Shapes

6px for menu items, small chips and 28px buttons, 8px for fields and 32px buttons, 10px for cards and menus, 14px for dialogs. Checkboxes are 5px and keyboard hints 4px. Avatars and labels are fully round.

## Components

### Crew strip

The signature component. Four slots in a fixed order: **Lead, Design, Dev, QA**. Quiet grey initials for everyone, a solid colour with a sun ring for the person who has it, and a dashed circle for a role nobody fills. It appears on every issue row and board card. On an issue it grows into the handoff strip, which adds names and dates.

Who has it comes from the workflow state, not from a separate field on the issue. Each state names a role, or nobody. When nobody fills that role, the lead gets the issue.

In New issue each slot is a button. An empty one says Add, or Not needed when no state in that team is for that role. Not needed is a hint: a person can still be added.

### Status marks

A circle that fills as work moves: Backlog dashed, To do empty, In design a quarter, In progress half, In QA three quarters, Done a tick, Canceled a dash. It sits beside the state's name, or in a group headed by it.

### Priority marks

A slanted staff that gains strokes: Low one, Medium two, High three. Urgent is a red flag, and the only coloured one. The slant matters: upright, these read as the letters F and E.

### Buttons

One Primary per page. Everything else is Secondary (outlined) or Ghost. 28px in headers and rows, 32px in dialogs and forms.

New issue in the sidebar is the Primary on issue screens, so Create issue in a page header is Secondary.

### AI answers

The AI chat page and an issue's AI tab share one conversation, `src/components/ai/ai-conversation.tsx`. A question is a `sunken` block on the right. An answer is plain text across the page, without a bubble, a name or an avatar. What the AI looked at or changed is a quiet line each, with a tick once it is done or a cross when it didn't work, so it never claims a change it has not made. Issue ids in an answer are links. Pictures in an answer are links too and never load by themselves: a picture's address could carry off what the AI has read.

While it works, one line says what it is doing. An answer that breaks off says so, and offers Try again where asking twice changes nothing. Where someone can't write, a line says why in place of the box.

### Selection and counts

A checked box is filled with `text`, not sun. The current sidebar item is `raised` with semibold text, not sun. The current settings item is `sunken`. An unread item has a sky dot, and an unread count is a plain number. The item open in the Inbox is on `selected`: it is the one thing the page is about.

### Focus

A 2px ring in `text` with a 1px offset, on every interactive control. Text fields and selects have no offset ring: their border turns to `text` and thickens to 2px.

### Charts

One colour per meaning: green done, sky in progress, `line` not started. A single series uses a single colour. Reference lines are dashed and named at the end. A bar has its number written at its end, and a chart's numbers can all be read without seeing it.

A project's bar is its span: filled as far as it is done, dashed while it is planned, grey when it is paused or cancelled. Cancelled issues count nowhere, neither as done nor as left.

## Do's and Don'ts

**Do**

- Show who has the issue wherever an issue appears.
- Resolve every colour from a token. Light and dark are equal.
- Keep every feature reachable from the keyboard and the command palette. H hands the open issue to the next person.
- Offer Undo in the message after an issue changes hands.
- Keep motion short, around 100ms, and only to show a change of state.

**Don't**

- Use yellow for decoration, warnings or text.
- Tint a row or a card to show status.
- Add gradients, glass, illustrations or oversized headings inside the app.
- Put a shadow on something that is not raised.

## Not built yet

**Cycle forecast.** Which open issues may not make it by the last day.
