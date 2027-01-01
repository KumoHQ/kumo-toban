# Run your own Kumo Toban

You need [Docker](https://docs.docker.com/get-docker/) with Compose 2.24 or newer, 4 GB of memory for Docker, and about 6 GB of disk. The build uses 2 GB of the memory, and Kumo about 1 GB when it runs. On a computer where other containers are running, make sure that much is free: Docker stops containers when it runs out.

## Try it

```bash
git clone https://github.com/KumoHQ/kumo-toban.git
cd kumo-toban
docker compose up -d
```

The first start builds the app, which takes a few minutes. Then:

1. Open <http://localhost:3000> and enter any email address.
2. Open <http://localhost:8025>. Your sign-in code is there: until you set up email, Kumo's emails go to this inbox instead of the internet.
3. Name your workspace.

The first person to sign in on a new server makes the workspace, and everyone else joins by invitation. So sign in yourself before you give the address to others.

## Put it on a server

Point a domain at the server, then make a settings file:

```bash
cp .env.example .env
```

Set these in it, and run `docker compose up -d` again:

```bash
SITE_URL=https://kumo.example.com
COMPOSE_FILE=docker-compose.yml:docker/https.yml
SMTP_URL=smtp://user:password@smtp.example.com:587
EMAIL_FROM=Kumo Toban <kumo@example.com>
```

- **Choose the address before your team starts.** Pictures already in comments and descriptions keep the address they were added at.
- **HTTPS** is set up for you: the second line opens ports 80 and 443 and gets a certificate from Let's Encrypt.
- **If you already have a proxy** such as nginx, Traefik or a Cloudflare tunnel, leave the second line out and point the proxy at port 3000. It has to pass WebSockets on.
- **Email** can go through any mail server, or through Resend with `RESEND_API_KEY`. In `SMTP_URL`, write special characters in the password as a web address does: `@` is `%40`. Use port 465 with `smtps://`.
- To read the first sign-in code before email works, open the inbox through SSH: `ssh -L 8025:localhost:8025 you@server`. It is never open to the internet.

`.env.example` lists every setting. After you change one, run `docker compose up -d` again.

## Extras

These parts stay off, and say so in the app, until you add their keys to `.env`:

| Part | Setting |
| --- | --- |
| AI chat, and the AI in an issue | `ANTHROPIC_API_KEY` |
| Documents from Google Drive. Kumo shares each file it makes there by link: anyone who has the link can edit it | `GOOGLE_SERVICE_ACCOUNT_EMAIL`, `GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY` |
| Letting the AI search inside those documents | `GOOGLE_GENERATIVE_AI_API_KEY` |

Kumo's API is at `/api/v1` and its MCP server at `/mcp`, both at your own address. Make a key under Settings, API keys. A key never does more than the person who made it may do, and stops working for a workspace when they leave it.

Two parts are not in the Docker setup: the phone app, which is next, and the automatic UI tests, which run on Trigger.dev.

## The phone app

### Connect your phone

The shared phone app from 1.0.1 signs in to existing accounts only. Before upgrading the phone, update your server to the latest version and rebuild its Docker images with `docker compose up -d --build`. Check that `https://your-server.example/api/auth/phone/ok` returns `{"ok":true}`. A 404 means the server still needs the phone sign-in route. The app never retries on the web registration route.

Each person should sign in on the web first and join a workspace. Only registered addresses receive a code from the phone sign-in screen. See the [mobile privacy policy](mobile-privacy.md).

1. On the server, use a public or private HTTPS address with a certificate the phone trusts. The Docker proxy serves the website, sign-in and live updates at that same address. If you supply your own proxy, forward WebSockets too.
2. In the server’s `.env`, set `APP_TRUSTED_ORIGINS=kumotoban://` and run `docker compose up -d`. New copies of `.env.example` include it. If you already allow another app, append `,kumotoban://` to the list. To turn off app sign-in, set the value to empty.
3. Create your workspace on the web, invite your team and check that sign-in emails arrive. The phone needs an existing workspace to show issues.
4. On Android, [install Kumo Toban from Google Play](https://play.google.com/store/apps/details?id=co.kumohq.toban).
5. Open Kumo Toban, enter the website address (for example `https://toban.example.com`) and tap **Connect**. Check the server address before entering your email and the six-digit code.

Use the server address alone, without a workspace path. The address `localhost` on a phone points to the phone itself. Updates install over the existing app. The shared app has an in-app Inbox. Push delivery, crash reporting and automatic opening of links from your domain are off.

**Change server** is on the sign-in screen and in the workspace switcher. Sign out first to end your session on the server. Disconnect also works offline and removes the local session, including any unsynced work. If a saved server stops responding during startup, wait for the **Change server** button.

### Android without Google Play

The [signed APK on GitHub](https://github.com/KumoHQ/kumo-toban/releases/tag/mobile-v1.0.0) is the earlier 1.0.0 release. If you need that version, open the APK on Android and allow installation from your browser or file manager if prompted. You can turn that permission off after installation. For the current version without Google Play, [build from source](#build-your-own-client).

### Build your own client

Run `bun install --frozen-lockfile` at the repository root. Then, from `apps/mobile`, sign in with [EAS CLI](https://docs.expo.dev/build/setup/) and run `eas init` to create or link your Expo project. In `app.settings.json`, set `easProjectId` to the project ID and `expoOwner` to the Expo account that owns it.

Choose your own `appId`. Android won't install an APK signed with your key over the official app with the same ID. Use a different ID to keep both installed.

- **Server picker** — Leave `webUrl` empty and keep `scheme` set to `kumotoban`. Users enter the server address when they open the app.
- **One server** — Set `webUrl` to your address and choose your own `scheme`. Set `EXPO_PUBLIC_CONVEX_URL` and `EXPO_PUBLIC_CONVEX_SITE_URL` in your Expo project's production environment. Both use your website address for Docker. Add the scheme to `APP_TRUSTED_ORIGINS` in the server’s `.env`, for example `kumotoban://,myteam://`, and run `docker compose up -d` on the server.

For either setup, run `eas build --platform android --profile internal` from `apps/mobile` to get an [installable APK](https://docs.expo.dev/build-reference/apk/). For an iPhone build, use `eas build --platform ios`.

These parts stay off, and say so in the app, until you add their keys to `.env`:

| Part | Setting |
| --- | --- |
| AI chat, and the AI in an issue | `ANTHROPIC_API_KEY` |
| Documents from Google Drive. Kumo shares each file it makes there by link: anyone who has the link can edit it | `GOOGLE_SERVICE_ACCOUNT_EMAIL`, `GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY` |
| Letting the AI search inside those documents | `GOOGLE_GENERATIVE_AI_API_KEY` |

Kumo's API is at `/api/v1` and its MCP server at `/mcp`, both at your own address. Make a key under Settings, API keys. A key never does more than the person who made it may do, and stops working for a workspace when they leave it.

Two parts are not in the Docker setup: the phone app, which is next, and the automatic UI tests, which run on Trigger.dev.

## The phone app

### Connect your phone

The shared phone app from 1.0.1 signs in to existing accounts only. Before upgrading the phone, update your server to the latest version and rebuild its Docker images with `docker compose up -d --build`. Check that `https://your-server.example/api/auth/phone/ok` returns `{"ok":true}`. A 404 means the server still needs the phone sign-in route. The app never retries on the web registration route.

Each person should sign in on the web first and join a workspace. Only registered addresses receive a code from the phone sign-in screen. See the [mobile privacy policy](mobile-privacy.md).

1. On the server, use a public or private HTTPS address with a certificate the phone trusts. The Docker proxy serves the website, sign-in and live updates at that same address. If you supply your own proxy, forward WebSockets too.
2. In the server’s `.env`, set `APP_TRUSTED_ORIGINS=kumotoban://` and run `docker compose up -d`. New copies of `.env.example` include it. If you already allow another app, append `,kumotoban://` to the list. To turn off app sign-in, set the value to empty.
3. Create your workspace on the web, invite your team and check that sign-in emails arrive. The phone needs an existing workspace to show issues.
4. On Android, [install Kumo Toban from Google Play](https://play.google.com/store/apps/details?id=co.kumohq.toban).
5. Open Kumo Toban, enter the website address (for example `https://toban.example.com`) and tap **Connect**. Check the server address before entering your email and the six-digit code.

Use the server address alone, without a workspace path. The address `localhost` on a phone points to the phone itself. Updates install over the existing app. The shared app has an in-app Inbox. Push delivery, crash reporting and automatic opening of links from your domain are off.

**Change server** is on the sign-in screen and in the workspace switcher. Sign out first to end your session on the server. Disconnect also works offline and removes the local session, including any unsynced work. If a saved server stops responding during startup, wait for the **Change server** button.

### Android without Google Play

The [signed APK on GitHub](https://github.com/KumoHQ/kumo-toban/releases/tag/mobile-v1.0.0) is the earlier 1.0.0 release. If you need that version, open the APK on Android and allow installation from your browser or file manager if prompted. You can turn that permission off after installation. For the current version without Google Play, [build from source](#build-your-own-client).

### Build your own client

The public source in `apps/mobile` builds a server picker for Android and iPhone. For a branded app locked to one server, use an [Expo](https://expo.dev) account and follow these steps.

1. In `app.settings.json`, set `webUrl` to your address, and choose your own `appId` and `scheme`. Set `easProjectId` to the ID from `eas init` and `expoOwner` to your Expo account.
2. Set `EXPO_PUBLIC_CONVEX_URL` and `EXPO_PUBLIC_CONVEX_SITE_URL` on expo.dev, both to your address for Docker.
3. Add your scheme to `APP_TRUSTED_ORIGINS` in `.env`, for example `kumotoban://,myteam://`, and run `docker compose up -d`.
4. Run `eas build` from `apps/mobile`.

These parts stay off while their setting is empty:

| Part | Setting |
| --- | --- |
| Notifications on Android | `googleServicesFile` in `app.settings.json`: the path of the `google-services.json` from your Firebase project |
| Links to issues open the app | `IOS_APP_ID`, `ANDROID_APP_ID` and `ANDROID_CERT_SHA256` in `.env` |
| Crash reports | `sentryUrl` in `app.settings.json`, and `EXPO_PUBLIC_SENTRY_DSN` on expo.dev |

## Back up

Everything is in one Docker volume, `kumo_data`: the database, the files and the keys. Stop Kumo so that nothing changes during the copy:

```bash
docker compose stop
docker run --rm -v kumo_data:/data -v "$PWD":/backup alpine tar czf /backup/kumo-backup.tgz -C /data .
docker compose up -d
```

To put a backup into a new, empty Kumo:

```bash
docker compose down
docker run --rm -v kumo_data:/data -v "$PWD":/backup alpine sh -c "rm -rf /data/* && tar xzf /backup/kumo-backup.tgz -C /data"
docker compose up -d
```

## Update

Make a backup first. Then:

```bash
git pull
docker compose up -d --build
```

This doesn't change the phone app. If you built it, repeat the [build steps](#build-your-own-client) and give people the new version.

## When something is wrong

```bash
docker compose ps          # setup should say "Exited (0)", the rest "running"
docker compose logs setup  # what happened when Kumo was put into Convex
docker compose logs web
```

- **The page opens but keeps loading:** `SITE_URL` has to be the exact address in the browser, with `http` or `https` and the port.
- **Port 3000 is taken:** set `PORT=3001` in `.env`.
- **The build stops without an error, or says "Killed":** Docker needs more memory. In Docker Desktop it is under Settings, Resources.

## What runs

| Service | What it does |
| --- | --- |
| `web` | Kumo's pages |
| `backend` | [Convex](https://github.com/get-convex/convex-backend): the database, files and server code. It has its own licence, FSL-1.1 |
| `setup` | Puts Kumo's server code and your settings into Convex, then stops |
| `proxy` | [Caddy](https://caddyserver.com): one address for all of it, and HTTPS |
| `mail` | [Mailpit](https://mailpit.axllent.org): the inbox for trying it out |
