#!/bin/sh
# Puts Kumo's functions and the settings from .env into Convex. Runs on every
# `docker compose up`, and doing it again changes nothing.
set -eu

convex() { node /app/node_modules/convex/bin/main.js "$@"; }

credentials=/convex/data/credentials
CONVEX_SELF_HOSTED_ADMIN_KEY=$(/convex/generate_key "$(cat $credentials/instance_name)" "$(cat $credentials/instance_secret)")
export CONVEX_SELF_HOSTED_ADMIN_KEY CONVEX_SELF_HOSTED_URL=http://backend:3210

# Without a way to send email, it goes to the inbox that comes with the setup.
if [ -z "${SMTP_URL:-}" ] && [ -z "${RESEND_API_KEY:-}" ]; then
  SMTP_URL=smtp://mail:1025
fi
EMAIL_FROM=${EMAIL_FROM:-Kumo Toban <kumo@localhost>}
export SMTP_URL EMAIL_FROM

settings=$(mktemp)
for name in SITE_URL EMAIL_FROM SMTP_URL RESEND_API_KEY ANTHROPIC_API_KEY GOOGLE_GENERATIVE_AI_API_KEY \
  GOOGLE_SERVICE_ACCOUNT_EMAIL GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY GOOGLE_DRIVE_IMPERSONATE_EMAIL APP_TRUSTED_ORIGINS EXPO_ACCESS_TOKEN; do
  # A setting taken out of .env is emptied here too.
  printf '%s=`%s`\n' "$name" "$(printenv "$name" || true)" >>"$settings"
done
# Signs everyone's sessions, so it is made once and then kept. When the list
# can't be read, the script stops here instead of making a new one.
saved=$(convex env list)
if ! printf '%s\n' "$saved" | grep -q '^BETTER_AUTH_SECRET=.'; then
  echo "BETTER_AUTH_SECRET=$(openssl rand -hex 32)" >>"$settings"
fi
convex env set --force --from-file "$settings"
rm "$settings"

convex deploy --yes --typecheck disable --codegen disable

echo "Kumo is ready at $SITE_URL"
