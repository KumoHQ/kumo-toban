# Extensions

Where a copy of Kumo keeps what it adds: tables, HTTP routes, scheduled jobs, MCP tools, API key scopes and platform roles. The web app has the same in `apps/web/src/extensions`, and the phone app keeps its name and addresses in `apps/mobile/app.settings.json`.

The rest of the code calls these files and never changes them. Keep your own code here, or in new files called from here, and updates to Kumo merge without conflicts.
