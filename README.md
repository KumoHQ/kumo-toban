# Kumo Toban

Project management where every issue shows who has it now. Made by [KumoHQ](https://www.kumohq.co).

[![Checks](https://github.com/KumoHQ/kumo-toban/actions/workflows/checks.yml/badge.svg?branch=main)](https://github.com/KumoHQ/kumo-toban/actions/workflows/checks.yml)
[![Coverage of the server and the phone app](https://img.shields.io/codecov/c/github/KumoHQ/kumo-toban?label=server%20and%20phone%20coverage)](https://codecov.io/gh/KumoHQ/kumo-toban)
[![Licence: AGPL-3.0](https://img.shields.io/badge/licence-AGPL--3.0-blue)](LICENSE)

![A board in Kumo Toban: every card shows the lead, designer, developer and tester, with a yellow ring around the one who has it now](docs/images/board.png)

当番 (*tōban*) is Japanese for the person whose turn it is. An issue in Kumo has up to four people: a lead, a designer, a developer and a tester. The state it is in says whose turn it is, so moving the issue hands it to the next person. Nobody has to ask who is on it, and nobody has to assign it again.

![An open issue: a strip shows who had it, until when, and who has it now](docs/images/issue.png)

## What you get

- **Lists and boards** with filters, saved views, labels, sub-issues, checklists and relations.
- **Your own states** for each team, and the role that has an issue in each one.
- **Cycles, projects and milestones**, with progress and how long issues wait with each role.
- **An inbox** for the issues that come to you, and for mentions.
- **The keyboard**: press `?` for the shortcuts and `⌘K` to jump anywhere.
- **AI**, when you add an Anthropic key: a chat that knows your workspace, and an agent in every issue.
- **An API and an [MCP server](docs/mcp-setup.md)**, so that Claude and other tools can read and change issues.

## On your phone

Check your inbox, hand off issues and add photos to comments on your team's server. [Set up mobile sign-in](docs/self-hosting.md#the-phone-app) and sign in on the web first.

<a href="https://play.google.com/store/apps/details?id=co.kumohq.toban"><img src="docs/images/google-play.png" alt="Get Kumo Toban on Google Play" width="168"></a>

## Work with your AI agent

Ask your agent to “pick the next unblocked card, build it, attach proof and open a PR”. Or start with a question like “Which cards are waiting on me?”

The [12 Toban skills](docs/agent-skills.md) work in the repository you manage with Toban. [Connect your agent to your server](docs/mcp-setup.md), then run this in that repository.

```bash
npx skills@1.13.1 add KumoHQ/kumo-toban --skill "toban-*"
```

Start with `toban-setup` and try `toban-standup` for a read-only update. The skills work with your agent's own model. Thanks to [Matt Pocock](https://github.com/mattpocock/skills) for the planning and engineering workflows that inspired them.

## Run it

You need [Docker](https://docs.docker.com/get-docker/).

```bash
git clone https://github.com/KumoHQ/kumo-toban.git
cd kumo-toban
docker compose up -d
```

The first start takes a few minutes. Then open <http://localhost:3000> and enter any email address. Your sign-in code is in the inbox at <http://localhost:8025>. You need no accounts and no settings to try it.

[Run your own Kumo Toban](docs/self-hosting.md) has the rest: your own domain, email, the phone app, backups and updates.

## Change it

[CONTRIBUTING.md](CONTRIBUTING.md) says how to run it from source and where things are. It is built with Next.js, [Convex](https://convex.dev) and Expo.

Bug reports and ideas are welcome in [issues](https://github.com/KumoHQ/kumo-toban/issues), and questions in [discussions](https://github.com/KumoHQ/kumo-toban/discussions). If you found a security problem, [report it privately](https://github.com/KumoHQ/kumo-toban/security/advisories/new) instead.

## Who makes it

[KumoHQ](https://www.kumohq.co) builds AI systems, web apps and mobile apps for growing businesses. We made Kumo Toban to run our own projects, and we use it every day.

## Licence

Copyright © 2026 KumoHQ Software Services LLP.

Kumo Toban is free software under the [GNU Affero General Public License, version 3](LICENSE). If you change it and let other people use your version over a network, offer them its source code.
