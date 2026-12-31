# Working on Kumo Toban

Bug reports and ideas are welcome: open an issue. We can't take code from outside yet, because the agreement that contributors will sign isn't ready. You are free to change your own copy under [its licence](LICENSE). Everyone here keeps to the [code of conduct](CODE_OF_CONDUCT.md).

## Run it from source

You need [Bun](https://bun.sh) 1.2.19 or newer, Node 24, and Docker for the test inbox. Convex, the database and server code, runs on your computer. You need no account.

1. Install, and start an inbox for the emails:

   ```bash
   bun install
   docker run -d --name kumo-mail -p 1025:1025 -p 8025:8025 axllent/mailpit
   ```

2. Set up Convex. When it asks, choose to start without an account:

   ```bash
   cd packages/backend
   bunx convex dev --once
   bunx convex env set SITE_URL http://localhost:3001
   bunx convex env set BETTER_AUTH_SECRET "$(openssl rand -hex 32)"
   bunx convex env set EMAIL_FROM "Kumo Toban <kumo@example.com>"
   bunx convex env set SMTP_URL smtp://localhost:1025
   cd ../..
   ```

3. Tell the web app where Convex is:

   ```bash
   grep -E '^CONVEX_(SITE_)?URL=' packages/backend/.env.local | sed 's/^/NEXT_PUBLIC_/' > apps/web/.env.local
   ```

4. Start both:

   ```bash
   bun run dev:app
   ```

Open <http://localhost:3001> and enter any email address. The code is in the inbox at <http://localhost:8025>.

If you use a Convex account instead, its servers can't reach the inbox on your computer. Set `RESEND_API_KEY`, or an `SMTP_URL` they can reach. [.env.example](.env.example) lists the other settings, such as the key for the AI. They go in with `bunx convex env set` too.

The phone app has its own steps in [the guide](docs/self-hosting.md#the-phone-app).

## Check a change

```bash
bun run check-types
bun run test
```

## Where things are

| Folder | What is in it |
| --- | --- |
| `apps/web` | The web app: Next.js, Tailwind and shadcn/ui. [DESIGN.md](apps/web/DESIGN.md) says how it should look |
| `apps/mobile` | The phone app: Expo |
| `packages/backend/convex` | The tables (`schema.ts`), the server code, the API and the MCP server |
| `packages/trigger` | Automatic UI tests, which run on [Trigger.dev](https://trigger.dev). The app works without it |
| `docker` | The Docker setup |

[CONTEXT.md](CONTEXT.md) explains the words we use, and [docs/adr](docs/adr) why some things are the way they are.

To add parts of your own, put them in the [extensions](packages/backend/convex/extensions/README.md) folders. Updates to Kumo then merge without conflicts.
