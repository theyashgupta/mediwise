# Deploy

Production costs zero until users arrive. It runs in these places:

| Part | Where | Source |
|---|---|---|
| Web (`apps/web`) | Cloudflare Pages project `mediwise`, `https://app.mediwise.theyashgupta.me` (alias `https://mediwise.pages.dev`), static Vite build that GitHub Actions uploads with `wrangler pages deploy` | `apps/web/public/_redirects`, `.github/workflows/deploy-web.yml` |
| API and job worker (`apps/api`) | Render free web service `mediwise-api` (`srv-db6atpg473hc73dqkuo0`), `https://mediwise-api-ij2v.onrender.com`, Docker, region Singapore | `apps/api/Dockerfile`, `render.yaml` |
| Postgres, Auth, Storage | Supabase project `mediwise-prod` (ref `adnvhcharmqykmlyrepq`, `ap-south-1` Mumbai) | `apps/api/src/db/migrations` |

On draft pull requests, `.github/workflows/check.yml` runs `pnpm check` and `pnpm size`.
Ready pull requests and main pushes run `pnpm check:static`, bundle size, coverage and e2e.
The `check` gate on ready pull requests also requires the [applicable perf and Android jobs](testing.md#in-ci).
On every main push, `deploy-web.yml` calls `check.yml` once. Only [web changes](#deploy-the-web)
normally trigger a deployment on push.

Never commit a secret. Put API values in the Render dashboard only. The web values live in the GitHub repository secrets and variables. `apps/web/.env.prod` in the main checkout holds a copy for the manual deploy, and git ignores it. `apps/api/.env.prod` is the local copy of the API values.

## Test builds use dev

The iOS Debug and Android debug workflows build MediWise Test.
They use the Render service `mediwise-api-dev` and the Supabase project `mediwise-dev`.

A local Debug build uses the backend from the web files of the last sync.
The Debug build fails if the synced web files contain a production API or Supabase host.
Replace any production values in `apps/web/.env.native.local` with dev values.
Before you build, run the sync again from the repository root.

```sh
pnpm turbo run sync --filter @mediwise/mobile --force
```

Set these variables on `mediwise-api-dev` in Render.

- `DATABASE_URL`
- `SUPABASE_URL`
- `SUPABASE_SERVICE_ROLE_KEY`
- `ANTHROPIC_API_KEY`
- `ANTHROPIC_USER_SALT`
- `DATA_KEY_V1`

Use the existing dev key for `DATA_KEY_V1`. A new key cannot decrypt stored dev data.
A local API with `RUN_WORKER` enabled on the same dev database can take the same report jobs.

Set the three `DEV_VITE_` GitHub secrets in the [table below](#web-github-settings-secrets-and-variables-actions).
In Supabase, add `me.theyashgupta.mediwise.test://auth/callback**` to the redirect URLs for `mediwise-dev`.

## Build

- `pnpm build` from the root builds `packages/engine` and `packages/shared` to `dist` first, then `apps/api` and `apps/web`. Turbo orders the builds through `dependsOn: ["^build"]`.
- The Dockerfile runs the same build and starts the API with `node dist/index.js`. `tsx` is a dev dependency only.
- Each package `exports` map sends `types` and the `development` condition to `src`, and every other import to `dist`. Plain `node` and `vite build` use `dist`. Vitest, Vite dev and the `tsx` scripts (which pass `--conditions=development`) use `src`, so they need no build first.
- Check a build locally without Docker:

  ```sh
  pnpm build
  cd apps/api && node --env-file=.env dist/index.js
  curl http://localhost:3001/health
  ```

## Render free: sleep and wake

- Render gives each workspace 750 free instance hours each month. That covers only 1 service that stays awake all month. If the workspace uses all the hours, Render suspends its free web services until the next month.
- Render stops a free web service after 15 minutes with no incoming request.
- The next request wakes it. That first request can take up to a minute. The web waits for the answer. Render can refuse the wake (see below).
- The job worker sleeps with the API. A report upload wakes the API, and the web asks for the report status while it waits, so the API stays awake until the report is done.
- A job cut off by a stop is claimed again after 10 minutes.
- The rate limits count in memory, so a stop resets them (see Production limits in the API).

### Render refuses to wake the API

On 2026-12-26 Render did not wake the production API for about 30 minutes. `mediwise-api-dev` did not wake in 100 seconds.

- The requests to the production API got status 429 with the header `x-render-routing: hibernate-rate-limited`. They did not reach the app.
- The answer can also be a Cloudflare challenge page (header `cf-mitigated: challenge`).
- The Render [free service docs](https://render.com/docs/free) do not name this header, a 429 or a wake limit.
- Other projects report that Render sends it in front of a sleeping free service. Some link it to repeated or parallel requests ([report 1](https://github.com/W1neSkin/pdf-epub-converter/pull/5), [report 2](https://github.com/fredokim/boilplate-react/pull/3)). We found no statement from Render about this.
- The cause of our failure is not known. The 2 candidates are 14 deploys in about 2 hours, and our health requests (about 1 each 10 minutes, plus retries).

Fix: start a new full deploy of the live commit in Render. On 2026-12-26 the Render API call "trigger deploy" did this for `mediwise-api` (all times UTC):

- 05:49:03: deploy `dep-dcnlajqvcj2c73e30pc0` started (trigger `api`, the same commit `6c7f2fad`, full build, no cache clear).
- 05:50:01: the deploy was live.
- About 05:52: `/health` answered 200 to an outside request.
- About 06:13: 1 request after 21 idle minutes woke the API normally (200 in 37.6 seconds).

In the dashboard, the nearest option is Manual Deploy, then Deploy latest commit. Use it only if the latest commit is the live commit. If it is not, for example after a rollback or a failed deploy, use the Render API call "trigger deploy" (`POST /services/{serviceId}/deploys`) with `commitId` set to the live commit. Without `commitId`, the call deploys the latest commit. The API call does not turn off automatic deploys, but Deploy a specific commit in the dashboard does ([Render deploy docs](https://render.com/docs/deploys)). Restart service and the dashboard options were not tried for this failure.

### Health check rule

This rule applies to each check by a person or an agent.

1. Read the deploy state on the Deploys page of the service in Render. A live deploy does not show that the instance is awake.
2. Send at most 1 outside request, with a long timeout: `curl -i -m 120 https://mediwise-api-ij2v.onrender.com/health`. A retry counts as a request.
3. If the answer is 429 with `hibernate-rate-limited`, or a page with `cf-mitigated: challenge`, stop the requests and use the fix above.
4. If the request times out, do not send it again. A timeout does not prove that Render refused the wake. Find the cause in the Render logs. If they show no cause, use the fix above.

`scripts/smoke.sh` sends 1 wake request to the API. The Keep-alive workflow sends 1 to the API and 1 to the CMS. A refused wake gets no retry.

## Keep the free projects awake

The Supabase free plan pauses a project after about one week with no database request. The cron entries in `.github/workflows/keep-alive.yml` specify 05:17 and 17:47 UTC each day. To start a run manually, select **Actions > Keep-alive > Run workflow**.

[GitHub can delay a scheduled run](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows#schedule) when its load is high. Do not expect the exact start time. We measured these start times from 2026-12-16 to 2026-12-25.

- Morning runs started between 10:47 and 15:59 UTC.
- Evening runs started between 20:34 and 23:49 UTC.

The job summary shows 1 line per target.

- **Supabase**. The workflow sends `GET <project URL>/storage/v1/bucket` with the anon key to each project. For `mediwise-prod`, it uses `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`. For `mediwise-dev`, it uses `DEV_SUPABASE_URL` and `DEV_SUPABASE_ANON_KEY`. Each request uses `curl --fail --retry 3` with a 30-second timeout per attempt. If either project fails to return 200, the job fails.
- **CMS export**. The workflow sends 1 request to `GET https://cms.mediwise.theyashgupta.me/api/content/export?locale=en`. This request also queries the `cms` schema. A CMS failure gives a warning.
- **API reads**. The workflow sends 1 request to `GET https://mediwise-api-ij2v.onrender.com/health/reads`. An API failure fails the job.

Supabase Storage queries `storage.buckets` and returns 200 with an empty list. The anon role has no grant on the REST tables, so PostgREST returns 401 for those tables.

For each Render service, the workflow waits up to 120 seconds. The workflow never retries either Render request.

GitHub disables a scheduled workflow after 60 days with no repository activity. The last step runs `gh workflow enable` for `keep-alive.yml` and `supply-chain-scan.yml`. This resets the 60-day count even when a request fails.

To check it, open the Actions tab, select Keep-alive and read the summary of the last run.

If a project pauses:

1. Restore the project in the Supabase dashboard.
2. For `mediwise-prod`, redeploy `mediwise-api` and `mediwise-cms` in Render. For `mediwise-dev`, redeploy `mediwise-api-dev`. The CMS source lives in the private repository `theyashgupta/mediwise-site`.
3. Run Keep-alive by hand and make sure that each line shows 200.

## Environment variables

### API (Render service, Environment)

This table covers `mediwise-api`. For `mediwise-api-dev`, see [Test builds use dev](#test-builds-use-dev). Render asks for each `sync: false` value when you create the Blueprint.

| Variable | Required | Value in production |
|---|---|---|
| `DATABASE_URL` | yes | Supabase pooler URI for the `mediwise_app` role (Supabase dashboard, Connect, Transaction pooler, port 6543). |
| `SUPABASE_URL` | yes | `https://adnvhcharmqykmlyrepq.supabase.co` |
| `SUPABASE_SERVICE_ROLE_KEY` | yes | Service role key of `mediwise-prod`. Server only. |
| `ANTHROPIC_API_KEY` | yes | Anthropic key for production. Without it, every report fails. |
| `ANTHROPIC_USER_SALT` | yes | Random string of 32 or more characters, for example `openssl rand -hex 32`. Server only. Each Claude call sends an HMAC-SHA256 of the user id with this key as `metadata.user_id`. When it is empty, the calls send no user id. Do not change it, because a new value gives each user a new id at Anthropic. |
| `DATA_KEY_V1` | yes, until a rotation ends | Master key of the field encryption: 32 random bytes as base64, from `openssl rand -base64 32`. Server only. The API does not start without it. Keep a copy in the password manager: without this key, the encrypted columns cannot be read again. Never change it in place. To rotate, see "Field encryption (MEDI-166)". |
| `DATA_KEY_V2` | no | Newer master key during a rotation, same format. When it is set, new user keys are wrapped with it. |
| `CORS_ORIGINS` | yes | `https://app.mediwise.theyashgupta.me,https://mediwise.pages.dev,https://localhost,capacitor://localhost`, set by `render.yaml`. Origins that CORS allows, separated by commas. The first one is the main app origin, and Cashfree sends the buyer back there. |
| `WEB_ORIGIN` | no | Old name for one CORS origin. The API reads it only when `CORS_ORIGINS` is empty. Remove it after one release. |
| `RUN_WORKER` | yes | `true`, set by `render.yaml`. The report worker runs only when this is `true`. |
| `SUPABASE_JWT_SECRET` | no | Set only if the project signs access tokens with HS256. ES256 and RS256 tokens verify against the public JWKS. |
| `ANTHROPIC_MODEL` | no | Default `claude-sonnet-5-5`. Maps the names that no alias matches. |
| `ANTHROPIC_EXTRACT_MODEL` | no | Default `claude-haiku-5-5`. Reads the values off the report. |
| `ANTHROPIC_NARRATIVE_MODEL` | no | Default `claude-haiku-5-5`. Writes the report narrative. |
| `ANTHROPIC_FINDINGS_MODEL` | no | Default `claude-haiku-5-5`. Writes the text of each finding. |
| `CLAUDE_MONTHLY_CAP_CENTS` | no | Default `2000` (20 USD). At the cap, the worker pauses reads and logs one warning per hour. The API returns 503 for new Hindi translations. Cached Hindi stays available. Raise the cap and restart the service to resume paused reads. For a Claude call that may be billed but returns no usage, we count its estimated input (at most 100,000 tokens) and its output limit (at most 16,000 tokens) at the price of its model. If the SDK retries a call, we use only the final result and count the allowance at most once. Episode summaries, year review intros and Hindi translations share one failure count per user. After 5 failures in one hour, the API stops these calls for that user. Calls can resume when the oldest of those failures is one hour old. A service restart resets the count. |
| `CLAUDE_HARD_STOP` | no | Default `false`. Set `true` to return 503 for new uploads, manual retries of failed reports by owners or operators, and new Hindi translations. Cached Hindi stays available. Queued reads and automatic worker retries continue subject to the monthly cap. |
| `ADMIN_USER_ID` | no | Supabase user id that can open `/admin`, call `GET /admin/spend`, `GET /admin/credits`, `GET /admin/failed-reports`, `POST /admin/reports/:id/retry` and `POST /admin/reports/:id/release`, and that gets `costCents` in `GET /reports/:id`. Empty means the route answers 404 for everyone and no report shows a cost. |
| `ASSISTANT_ENABLED` | no | Default `false`. When `false`, every assistant route answers 404 and the web hides the Ask page entry points. |
| `ASSISTANT_REVIEW` | no | Default `false`. With `ASSISTANT_ENABLED=true`, only accounts that agree to the review on the Ask page can ask. The web reads it from `GET /me`, so no web variable exists. |
| `PAYMENTS_ENABLED` | no | Default `false`. When `false`, every `/payments` route answers 404. Set `true` only when the maintainer says enable. |
| `CASHFREE_APP_ID` | when payments are on | Cashfree app id. The API does not start with `PAYMENTS_ENABLED=true` and no app id. |
| `CASHFREE_SECRET_KEY` | when payments are on | Cashfree secret key. It also verifies the webhook signature. Server only. |
| `CASHFREE_ENV` | no | `sandbox` (default) or `production`. Use `production` only with production keys. |
| `PAYMENTS_WEBHOOK_URL` | no | `<API URL>/payments/webhook`. Sent with each order as `notify_url`, so payment webhooks arrive even before the dashboard webhook is set. Refund webhooks still need the dashboard webhook. |
| `PORT` | no | Render sets it. Do not set it. |
| `NODE_ENV`, `NO_COLOR` | no | The Dockerfile sets `production` and `1`. |
| `DEV_USER_ID` | no | Used only when `NODE_ENV=test`. Do not set it. |

### Web (GitHub, Settings, Secrets and variables, Actions)

Vite reads the `VITE_` variables when the web builds. The web workflow builds on GitHub Actions, so the values live in the repository secrets and variables. The Pages project has no build of its own, so variables set in the Cloudflare dashboard do nothing. After you change a value, run the deploy again (Actions, `deploy-web`, Run workflow).

The orchestrator sets these. Use the exact names. A workflow never prints a secret.

| Name | Kind | Required | Value in production |
|---|---|---|---|
| `CLOUDFLARE_API_TOKEN` | secret | yes | Cloudflare API token with the Cloudflare Pages Edit permission. |
| `CLOUDFLARE_ACCOUNT_ID` | secret | yes | Cloudflare account id that owns `mediwise`. |
| `VITE_API_URL` | secret | yes | `https://mediwise-api-ij2v.onrender.com`. No trailing slash. |
| `VITE_SUPABASE_URL` | secret | yes | `https://adnvhcharmqykmlyrepq.supabase.co` |
| `VITE_SUPABASE_ANON_KEY` | secret | yes | Anon (publishable) key of `mediwise-prod`. |
| `DEV_VITE_API_URL` | secret | Mobile tests | Service URL for `mediwise-api-dev` without a trailing slash. |
| `DEV_VITE_SUPABASE_URL` | secret | Mobile tests | Project URL for `mediwise-dev`. |
| `DEV_VITE_SUPABASE_ANON_KEY` | secret | Mobile tests | Anon key for `mediwise-dev`. |
| `VITE_PAYMENTS_ENABLED` | variable | no | Default `false`. `true` shows the credit packs and the Buy button. Set it with `PAYMENTS_ENABLED=true` on the API, never alone. |
| `VITE_CASHFREE_MODE` | variable | no | `sandbox` (default) or `production`. Must match `CASHFREE_ENV`. |
| `CMS_URL` | variable | no | Public URL of `mediwise-cms`, with no trailing slash. The web build uses the committed legal pages if this value is empty. |

The web workflow sets `VITE_APP_ORIGIN` and `VITE_LANDING_URL` directly. See Custom domains.

## First deploy (runbook)

Do the steps in this order. The API URL must exist before the web build, and the web URL must exist before CORS and Auth work.

### 1. GitHub

1. Push `main` to `github.com/theyashgupta/mediwise` (through `/ship`).
2. Open the Actions tab. Make sure the `check` workflow is green.

### 2. Render (API)

1. Sign in at dashboard.render.com with GitHub. No payment card is needed for the free plan.
2. Click New, Blueprint. Connect the `theyashgupta/mediwise` repository. Give Render access to this repository only.
3. `render.yaml` declares `mediwise-api` and `mediwise-api-dev`. Both use Docker on the free plan in Singapore. Manage `mediwise-cms` separately in the Render dashboard.
4. Enter the `sync: false` values for each service separately. Use [Test builds use dev](#test-builds-use-dev) for `mediwise-api-dev`.
5. Click Apply. Wait for the first deploy to show Live.
6. Copy the `mediwise-api` URL to `VITE_API_URL`. Copy the `mediwise-api-dev` URL to `DEV_VITE_API_URL`.
7. Check: `curl https://mediwise-api-ij2v.onrender.com/health` returns `{"status":"ok",...}`.

### 3. Cloudflare Pages (web)

GitHub Actions builds the web and deploys it with `wrangler pages deploy`. Cloudflare does not build from git. The project `mediwise` has no Git provider connected.

1. Set the GitHub secrets and variables from the table above.
2. Create the project with one manual deploy (see "Manual fallback" in Deploy the web). Log in first with `npx wrangler login`. Wrangler asks for the production branch. Enter `main`. The workflow cannot answer this question, so it needs a project that exists.
3. After that, each push to `main` deploys the web.
4. `apps/web/public/_redirects` sends every path to `index.html`, so a deep link such as `/reports/upload` loads the app.

### 4. Connect the parts

1. Render, `mediwise-api`, Environment: make sure that `CORS_ORIGINS` has the web origins (see Custom domains).
2. Supabase dashboard, `mediwise-prod`, Authentication, URL Configuration:
   - Site URL: `https://app.mediwise.theyashgupta.me`
   - Redirect URLs: add `https://app.mediwise.theyashgupta.me/**` and `https://mediwise.pages.dev/**`. This covers `/` (sign up), `/auth/callback` (Google) and `/reset-password` (password reset).
   - Keep `http://localhost:5173/**` only on `mediwise-dev`, not on production.
3. Google sign-in: follow "Google sign-in" below. The web needs no new variable and no new deploy.

### 5. Verify

1. Create a smoke test user in Supabase, Authentication, Users, Add user. Select Auto Confirm User.
2. Run the smoke test (next section). Every line must say `PASS`.
3. Open the web URL. Sign in. Upload a report. Make sure the report goes to `done` and shows a score.

## Google sign-in

The sign-in and sign-up pages always show "Continue with Google". When the Google provider is off in a Supabase project, the button shows "Google sign-in is not available yet" and the email form still works.

Flow: the web calls `signInWithOAuth` with `redirectTo` = `<web origin>/auth/callback?next=<page>`. Google returns to Supabase, Supabase returns to `/auth/callback` with a PKCE code, and the Supabase client swaps the code for a session. The callback route then opens `<page>`, or `/`. A cancel or an error opens `/login` with a message.

### 1. Google Cloud OAuth client (maintainer)

1. Open console.cloud.google.com. Select or create the project `mediwise`.
2. Open APIs and Services, OAuth consent screen. Set user type to External.
3. Enter the app name `MediWise`, a support email and a developer contact email.
4. Add the scopes `openid`, `.../auth/userinfo.email` and `.../auth/userinfo.profile`. These scopes need no Google review.
5. Add `theyashgupta.me` and `mediwise.pages.dev` as authorised domains.
6. Click Publish app. While the app is in Testing, only the listed test users can sign in.
7. Open Credentials. Click Create credentials, OAuth client ID. Select Web application. Name it `mediwise-web`.
8. Authorised JavaScript origins: add `http://localhost:5173`, `https://app.mediwise.theyashgupta.me` and `https://mediwise.pages.dev`.
9. Authorised redirect URIs: add these two URIs.
   - `https://wjdbyuzwefmsmnbvgrdt.supabase.co/auth/v1/callback` (dev, `mediwise-dev`)
   - `https://adnvhcharmqykmlyrepq.supabase.co/auth/v1/callback` (prod, `mediwise-prod`)
10. Click Create. Put the client ID in `GOOGLE_CLIENT_ID` and the client secret in `GOOGLE_CLIENT_SECRET`. Use the env vault. Do not paste them in chat.

### 2. Turn on the provider in Supabase (orchestrator)

Make a scratch folder outside the repository with one file, `supabase/config.toml`:

```toml
project_id = "mediwise"

[auth.external.google]
enabled = true
client_id = "env(GOOGLE_CLIENT_ID)"
secret = "env(GOOGLE_CLIENT_SECRET)"
skip_nonce_check = false
```

`config push` changes only the properties that the file declares. All other auth settings stay as they are.

1. Preview dev: `~/.claude/scripts/with-env.sh supabase config diff --workdir <scratch> --project-ref wjdbyuzwefmsmnbvgrdt`. Make sure that only `auth.external.google` shows as `update` or `local_only`.
2. Push dev: `~/.claude/scripts/with-env.sh supabase config push --workdir <scratch> --project-ref wjdbyuzwefmsmnbvgrdt`. Answer yes only for the auth change.
3. Do steps 1 and 2 again with `--project-ref adnvhcharmqykmlyrepq` for prod.
4. Make sure each project has the web URL in Authentication, URL Configuration, Redirect URLs: `http://localhost:5173/**` on dev, `https://app.mediwise.theyashgupta.me/**` and `https://mediwise.pages.dev/**` on prod.

### 3. Verify

1. Open `/login`. Click Continue with Google. Select an account. The dashboard opens.
2. Open Settings. The name is the name on the Google account. Security says "Your account is linked to Google."
3. Sign out. Click Continue with Google, then close the Google page with Cancel or Back. The sign-in page shows "You stopped the Google sign-in." The browser console shows no error.

## Auth email

Supabase Auth sends the sign-up, sign-in link, password reset, email change and invite emails through Resend SMTP. The sender is `MediWise <no-reply@mediwise.theyashgupta.me>`. The templates are in `supabase/templates`. `node scripts/render-email-previews.mjs` checks each template and writes the previews to `docs/design/emails`.

Limits: Resend free sends 100 emails a day and 3,000 a month. Dev and prod use the same Resend account, so they share this limit. Supabase sends at most 30 auth emails an hour per project (`email_sent` below).

When you run the app locally against dev, never sign up or ask for a reset link with a made-up address on a real domain, such as `theyashgupta.me`: the email bounces, and Supabase sends the maintainer a bounce warning. Use Resend's test inbox, `delivered+<purpose>@resend.dev`, which accepts every email and never bounces.

### Env-vault names

| Name | Value |
|---|---|
| `SMTP_HOST` | `smtp.resend.com` |
| `SMTP_PORT` | `465` |
| `SMTP_USER` | `resend` |
| `SMTP_PASS` | A Resend API key with Sending access for the domain `mediwise.theyashgupta.me` only |

### 1. Resend domain (maintainer)

1. Open resend.com. Make an account. Open Domains and click Add Domain.
2. Enter `mediwise.theyashgupta.me`. Select the region Tokyo (`ap-northeast-1`), the nearest region to the Supabase projects in Mumbai.
3. Open the domain settings. Make sure that Click tracking and Open tracking are off.
4. Open API Keys. Make a key named `mediwise-supabase`, with permission Sending access and the domain `mediwise.theyashgupta.me`. Put it in `SMTP_PASS` in the env vault. Do not paste it in chat.
5. Put the other three values from the table above in the env vault.

### 2. DNS at GoDaddy (orchestrator)

Add these records in the zone `theyashgupta.me`. Copy the MX and DKIM values exactly from the Resend domain page. The values below show the form for the Tokyo region.

| Type | Name | Value | Priority |
|---|---|---|---|
| MX | `send.mediwise` | `feedback-smtp.ap-northeast-1.amazonses.com` | 10 |
| TXT | `send.mediwise` | `v=spf1 include:amazonses.com ~all` | |
| TXT | `resend._domainkey.mediwise` | `p=<public key from the Resend domain page>` | |
| TXT | `_dmarc.mediwise` | `v=DMARC1; p=none;` | |

- SPF: the `send.mediwise` records cover the bounce address. Resend sends with that return path, so SPF passes for the subdomain.
- DKIM: the `resend._domainkey.mediwise` key signs every email for `mediwise.theyashgupta.me`.
- DMARC: `p=none` reports only. After one week with no failed emails, change it to `v=DMARC1; p=quarantine;`.
- Do not add a record with the name `mediwise`. That name is a CNAME to the landing page, and a CNAME cannot share its name with another record.
- Do not change a record on the apex `theyashgupta.me` (`@`). The apex carries iCloud Mail.

Click Verify DNS Records on the Resend domain page. Wait until the domain shows Verified.

### 3. Push the settings to Supabase (orchestrator)

Make a scratch folder outside the repository. Copy the templates into it with `mkdir -p <scratch>/supabase && cp -R supabase/templates <scratch>/supabase/`. Then add the file `<scratch>/supabase/config.toml`:

```toml
project_id = "mediwise"

[auth.rate_limit]
email_sent = 30

[auth.email]
otp_expiry = 3600

[auth.email.smtp]
enabled = true
host = "env(SMTP_HOST)"
port = "env(SMTP_PORT)"
user = "env(SMTP_USER)"
pass = "env(SMTP_PASS)"
admin_email = "no-reply@mediwise.theyashgupta.me"
sender_name = "MediWise"

[auth.email.template.confirmation]
subject = "Confirm your MediWise account"
content_path = "./supabase/templates/confirm-signup.html"

[auth.email.template.magic_link]
subject = "Your MediWise sign-in link"
content_path = "./supabase/templates/magic-link.html"

[auth.email.template.recovery]
subject = "Reset your MediWise password"
content_path = "./supabase/templates/recovery.html"

[auth.email.template.email_change]
subject = "Confirm your new MediWise email address"
content_path = "./supabase/templates/email-change.html"

[auth.email.template.invite]
subject = "You are invited to MediWise"
content_path = "./supabase/templates/invite.html"
```

The emails say "The link expires after 1 hour", so `otp_expiry` stays `3600`. Both projects had `3600` on 2026-10-13. The push fails with a parse error when an `SMTP_*` value is missing from the environment.

1. Preview dev: `~/.claude/scripts/with-env.sh supabase config diff --workdir <scratch> --project-ref wjdbyuzwefmsmnbvgrdt`. Make sure that only `auth.email.smtp.*`, `auth.email.template.*.subject` and `auth.rate_limit.email_sent` show as `update` or `local_only`. Lines that show as `remote_only` do not change.
2. Push dev: `~/.claude/scripts/with-env.sh supabase config push --workdir <scratch> --project-ref wjdbyuzwefmsmnbvgrdt`. Answer yes only for the auth change.
3. Do steps 1 and 2 again with `--project-ref adnvhcharmqykmlyrepq` for prod.

### 4. Verify

1. On dev, sign up with a new address that you can read. The email comes from `MediWise <no-reply@mediwise.theyashgupta.me>` and looks like `docs/design/emails/confirm-signup.png`.
2. Click the button in the same browser. The app opens and you are signed in.
3. On the sign-in page, click "Forgot your password?" and enter the same address. The email looks like `docs/design/emails/recovery.png`.
4. In Gmail, open the email menu and click Show original. SPF, DKIM and DMARC each show `PASS`.
5. Do steps 1 to 4 again on prod.

## Smoke test

`scripts/smoke.sh` needs `curl` and `jq`. It sends 1 `GET /health` request to wake the API. It waits up to 120 seconds and never retries the wake request.

After the API returns 200 with `status` set to `ok`, the script continues.

1. If you set `WEB_URL`, it checks CORS with another `GET /health` request. It also checks the SPA rewrite and the `noindex` header on `/share/*`.
2. It checks that `GET /share/:token` returns 404 for an unknown token without sign-in.
3. It signs in through Supabase and checks `GET /me`.
4. It creates a profile, lists its reports and downloads its CSV file. It checks that `GET /profiles/:id/export.csv` starts with the BOM and the first column name.
5. It deletes the profile.

```sh
API_URL=https://mediwise-api-ij2v.onrender.com \
WEB_URL=https://app.mediwise.theyashgupta.me \
SUPABASE_URL=https://adnvhcharmqykmlyrepq.supabase.co \
SUPABASE_ANON_KEY=<anon key> \
SMOKE_EMAIL=<smoke user email> \
SMOKE_PASSWORD=<smoke user password> \
scripts/smoke.sh
```

Do not type a secret into a shared terminal log. Load the values from a git-ignored file with `set -a; . ./smoke.env; set +a` first.

## Share from WhatsApp on Android

The manifest `share_target` sends a shared PDF or photo to `POST /share-target`. `sw.js` keeps the files in Cache Storage and opens `/reports/upload?shared=1`. Only an installed app shows in the Android share sheet. iOS Safari has no share target.

Do this test on an Android phone after each deploy that changes `sw.js` or the manifest:

1. Open Chrome and go to https://app.mediwise.theyashgupta.me. Sign in.
2. Open the Chrome menu. Select "Add to Home screen", then "Install".
3. If MediWise was installed before the deploy, remove it and install it again. Chrome can keep the old manifest for up to one day.
4. Open WhatsApp. Open a chat that has a lab PDF. Touch and hold the PDF. Select the share icon, then MediWise.
5. Make sure that MediWise opens "Upload a report" with the PDF in the list.
6. Make sure that this line shows above the list: "We added 1 file from another app. Check the profile. Then select Read my report."
7. Make sure that no upload starts. Select the profile, then select "Read my report". The upload uses one credit.
8. Do steps 4 to 7 again with a JPG photo.
9. Sign out. Do step 4 again. Sign in. Make sure that the PDF is in the list after sign-in.

To see Cache Storage, connect the phone with USB and open `chrome://inspect` on the Mac. Select the MediWise page, then Application, Cache Storage. After step 5, `mediwise-share` has no entries.

## Install and offline on a phone

`sw.js` keeps the app shell of one build in the cache `mediwise-shell-<version>`: `/` and the content-hashed files in `/assets`. It never keeps an API response. The build writes the version and the file list at the top of `sw.js`, so each deploy that changes a file gives a new worker and a new cache. The new worker waits until the user selects "Update". Then it deletes the caches of earlier builds, except the cache of the build before it.

Do this test on an Android phone after each deploy that changes `sw.js`, the manifest or `index.html`:

1. In Chrome, open https://app.mediwise.theyashgupta.me and sign in. Close the tab.
2. Open the app again in a new tab. Make sure that Home shows the "Install MediWise" banner.
3. Select "Not now". Open Home again. Make sure that the banner does not show. It shows again after 30 days.
4. Install the app from the Chrome menu. Open it from the home screen. Make sure that it opens with no address bar and that the status bar has the colour of the app theme.
5. Turn on airplane mode. Close the app and open it again. Make sure that it shows "You are offline" and no report data.
6. Turn off airplane mode. Make sure that the page content comes back.
7. In Cache Storage (see the section above), make sure that `mediwise-shell-<version>` holds only `/`, `/assets/...`, `site.webmanifest`, `robots.txt` and `sitemap.xml`.
8. After the next deploy, open the installed app. Make sure that "Update available" shows. Select "Update". The app loads the new build.

On an iPhone, open the app in Safari on two different days. On the second visit, Home shows the hint sheet with the Share and Add to Home Screen steps one time only.

## Deploy a change

- Merge to `main` and push. Render builds and deploys `main` on its own.
- GitHub Actions deploys the web app when a push changes its files or dependencies.
- Render waits for `/health` to answer 200 before it moves traffic to the new deploy. A failed health check keeps the old deploy live.
- On `SIGTERM` the API lets the job in hand finish, then exits.
- A wrangler deploy with `--branch` set to any name other than `main` is a preview. CORS blocks preview URLs, because `CORS_ORIGINS` names the production origins only.

## Deploy the web

`.github/workflows/deploy-web.yml` deploys the web on GitHub Actions:

- Every push to `main` runs `check.yml` once, including pushes in forks. Only
  `theyashgupta/mediwise` can deploy. The deploy job explicitly requires a successful `check`
  result and a run that has not been cancelled. Skipped jobs inside `check.yml` are expected.
- The `changes` job compares the previous main commit with the tip of the push. It requests a
  deploy for changes to `apps/web`, `packages`, `pnpm-lock.yaml` or `.github/workflows/deploy-web.yml`.
  If Git cannot compare the commits, the job requests a deploy.
- A `cms-published` event or a manual run requests a deploy regardless of the push diff.
  To start one by hand, open Actions, `deploy-web`, Run workflow.
- Only one deploy job runs at a time. With `queue: max` and `cancel-in-progress: false`, an
  older build that finishes checks late cannot replace a pending newer build or cancel an upload.
- It builds with `pnpm turbo run build --filter @mediwise/web` and the values from the table in Environment variables. Then `cloudflare/wrangler-action` uploads `apps/web/dist` to the project `mediwise`, branch `main`.
- For `refs/heads/main`, the job fetches `main` just before upload and compares the same paths
  with the build commit. If those files differ, it logs a notice and skips the upload, summary
  and smoke test. A newer docs-only commit permits the upload. A fetch or comparison error stops
  the job.
- To roll back, run `deploy-web` manually from a tag or a branch other than `main`. After checks
  pass, the job logs a notice, skips the comparison with `main` and deploys the selected ref.
- The job summary shows the production URL and the URL of this deploy.
- The last step loads `https://app.mediwise.theyashgupta.me` and fails when the page has no `MediWise` title.

### A tab that runs an earlier build

Each deploy changes the names of the files in `/assets`. Cloudflare Pages serves only the latest deploy, so a file of an earlier build is not on the server. `_redirects` then sends `index.html`, and the browser cannot load it as code. A tab that was open before the deploy asks for these old files when the user opens a page that the tab has not loaded yet.

The web recovers in this order:

1. The worker reads the old file from the shell of the build before, if the browser still keeps it. The tab continues on its build.
2. Vite sends `vite:preloadError`. `src/common/utils/reload-new-build.ts` reloads the page one time. The reload gets the new `index.html` and the new files.
3. The reload is one time for each build in each tab. When the same build fails again, for example during a Cloudflare outage, the page shows "MediWise has a new version." with an Update button that reloads the page. The page does not reload in a loop. Other page errors keep the TanStack Router error screen.

To test it, build the web two times with one changed string, serve the first `dist` with the `/* /index.html 200` fallback, open `/login`, put the second `dist` in its place, then sign in. Make sure that the page reloads one time and shows Home.

### Manual fallback

Use this when GitHub Actions is down. Run from the repository root of the main checkout, on an up-to-date `main`:

```sh
(cd apps/web && set -a && . ./.env.prod && set +a && VITE_API_URL=https://mediwise-api-ij2v.onrender.com VITE_APP_ORIGIN=https://app.mediwise.theyashgupta.me VITE_LANDING_URL=https://mediwise.theyashgupta.me pnpm build)
npx wrangler pages deploy apps/web/dist --project-name mediwise --branch main
```

The first line builds with the production variables. It sets `VITE_API_URL` on the command line, because an empty value in `.env.prod` makes the web call `http://localhost:3001`. It also sets the two public origins, because without them the OG tags and the manifest name `http://localhost:5173`. The second line uploads `apps/web/dist` as the production deploy of `https://app.mediwise.theyashgupta.me`. Wrangler prints a URL for the new deploy.

## Web legal pages (MEDI-194)

The CMS source lives in the private repository `theyashgupta/mediwise-site`.

The web build runs `apps/web/scripts/pull-content.ts` before `vite build`. The script reads `<CMS_URL>/api/content/export?locale=en` and writes terms, privacy, refunds and contact to `apps/web/content/legal.en.json`. `CMS_URL` is a repository variable, with no trailing slash. When `CMS_URL` is empty, or the CMS fails or sends a bad export, the build prints one warning and uses the committed snapshot. The build does not stop. `deploy-web.yml` also runs on the `cms-published` dispatch, so a publish deploys the web again. The policy page removes all HTML that the allowlist in `apps/web/src/common/utils/sanitize-html.ts` does not name. The date "Last change" comes from `updatedAt` in the export. The version and the consent records come from `policyVersion` in `packages/shared`, and a CMS edit does not change it. For a material change to the privacy policy or the terms, also increase `policyVersion` in a code change. The app then asks each user for the health data consent again. To update the committed snapshot, run `CMS_URL=<CMS URL> node apps/web/scripts/pull-content.ts` and commit the file.

### Export

`GET /api/content/export?locale=en|hi` returns one JSON object. It needs no sign-in. It sends `Cache-Control: public, max-age=60`. Any other locale returns 400.

- `pages`: one entry per published page, keyed by slug (`terms`, `privacy`, `refunds`, `contact`, `security`), with `title`, `description`, `html` and `updatedAt`.
- `faq`: the published FAQ items in `order`, each with `key`, `question` and `html`.
- When a Hindi field is empty, the export uses the English text.
- The privacy HTML has `<span id="washington"></span>` in the "United States" heading. The web app links to `#washington`.
- FAQ HTML preserves `{maxFiles}`, `{fileMb}`, `{totalMb}`, `{markers}`, `{maxProfiles}`, `{disclaimer}`.
- `title`, `description` and `question` are plain text and the export does not escape them. Escape them before they go into HTML. Only the `html` fields are HTML.

### Publish hook

The CMS sends a `repository_dispatch` event of type `cms-published` to both `theyashgupta/mediwise` and `theyashgupta/mediwise-site`. The `GITHUB_DISPATCH_TOKEN` token needs access to both repositories.

The CMS triggers the hook when you publish, unpublish or delete a published page or FAQ item. A draft save sends nothing. The CMS waits 5 s after the last change, then sends one dispatch per repository. If the CMS stops during the wait, publish again.

The server logs the result for each repository.

- `Sent the cms-published dispatch to <repository> (HTTP <status>).`
- `The cms-published dispatch to <repository> failed (HTTP <status>).`
- `The cms-published dispatch to <repository> failed.`

## Custom domains

The app runs at `https://app.mediwise.theyashgupta.me`. The alias `https://mediwise.pages.dev` stays live. Sign-in returns to the same origin because the web app sends `window.location.origin` as the redirect.

### Steps (orchestrator)

The orchestrator did steps 1 to 4 on 2026-10-13. Do them again only for a new domain.

1. At GoDaddy, add a CNAME for `app.mediwise` under `theyashgupta.me` that points to `mediwise.pages.dev`.
2. In Cloudflare Pages, add `app.mediwise.theyashgupta.me` to the `mediwise` project. Wait until the domain shows Active.
3. Supabase, Authentication, URL Configuration, on both projects:
   - `mediwise-prod`: Site URL `https://app.mediwise.theyashgupta.me`. Redirect URLs `https://app.mediwise.theyashgupta.me/**` and `https://mediwise.pages.dev/**`.
   - `mediwise-dev`: keep Site URL `http://localhost:5173` and Redirect URL `http://localhost:5173/**`.
4. Google Cloud, Credentials, `mediwise-web`, Authorised JavaScript origins: add `https://app.mediwise.theyashgupta.me`. Keep `https://mediwise.pages.dev` and `http://localhost:5173`. The redirect URIs do not change, because Google returns to Supabase.
5. Render, `mediwise-api`, Environment: set `CORS_ORIGINS` to `https://app.mediwise.theyashgupta.me,https://mediwise.pages.dev,https://localhost,capacitor://localhost`. Do this after the merge of MEDI-50. Until then the API reads `WEB_ORIGIN`.
6. Run the smoke test with `WEB_URL=https://app.mediwise.theyashgupta.me`. Every line must say `PASS`.

### Values for each deploy

| App | Variable | Value |
|---|---|---|
| API (Render) | `CORS_ORIGINS` | `https://app.mediwise.theyashgupta.me,https://mediwise.pages.dev,https://localhost,capacitor://localhost` |
| Web (`deploy-web.yml`) | `VITE_APP_ORIGIN` | `https://app.mediwise.theyashgupta.me` |
| Web (`deploy-web.yml`) | `VITE_LANDING_URL` | `https://mediwise.theyashgupta.me` |

- `VITE_APP_ORIGIN` goes into the OG and Twitter tags, `site.webmanifest` (`start_url`, `scope`), `robots.txt` and `sitemap.xml` of the app. Default `http://localhost:5173`.
- `VITE_LANDING_URL` is the "About MediWise" link in the app footer, also on the sign-in page. Default `http://localhost:3000`.

### Check

1. Open `https://app.mediwise.theyashgupta.me/site.webmanifest`. `start_url` and `scope` are `https://app.mediwise.theyashgupta.me/`.
2. Check CORS:

   ```sh
   curl -sI -H "Origin: https://app.mediwise.theyashgupta.me" https://mediwise-api-ij2v.onrender.com/health | grep -i access-control-allow-origin
   ```

   The answer names the origin. An origin outside the list gets no `Access-Control-Allow-Origin` header.

## Database migrations

Migrations are SQL files in `apps/api/src/db/migrations`, applied by Drizzle. `0000` to `0006` are applied on `mediwise-prod` (2026-10-12).

1. Apply a new migration to `mediwise-dev` first: `pnpm --filter @mediwise/api db:migrate`.
2. Apply it to production before you merge code that needs it. Use a connection string of a role that owns the tables. A shell value wins over `apps/api/.env`:

   ```sh
   cd apps/api
   (set -a; . ./.env.prod; set +a; pnpm db:migrate)
   ```

3. Read the migration SQL before you apply it. If it drops or renames a column, stop and ask the maintainer.

### Report titles (MEDI-80)

Do these steps in this order on `mediwise-prod`:

1. Apply migration `0023_report_titles` before you deploy the API. It adds `reports.title`, `reports.title_edited`, `report_files.lab_name` and `report_markers.report_file_id`. It drops nothing.
2. Deploy the API and the web.
3. Set the titles of the existing reports:

   ```sh
   cd apps/api
   (set -a; . ./.env.prod; set +a; pnpm db:backfill-titles)
   ```

4. Make sure that the log line gives the number of done reports.

A report read before MEDI-80 has no lab for each file. Its markers show the lab of the report, and its studies show no lab. To get the lab of each file and study, read the report again with `pnpm db:reread-reports --keep-classes`. That costs one read for each report.

### Consent records (MEDI-165)

Migration `0029_move_assistant_consents` copies the rows of `assistant_consents` into `consent_records` and then drops `assistant_consents`. The API before MEDI-165 reads that table in the data download and in account deletion. The API of MEDI-165 needs `consent_records`. Do these steps in this order on `mediwise-prod`, one after the other:

1. Apply migrations `0028` and `0029`.
2. Deploy the API and the web at once.

Between step 1 and step 2, the data download and account deletion of the old API answer 500. Do not wait between the steps.

After the deploy, every existing user sees the two consent boxes before the next upload. The value of `policyVersion` in `packages/shared` is the date of the policy text. If you deploy on a later day than that date, change it to the deploy date first.

### Field encryption (MEDI-166)

The API encrypts the free text and identity columns with AES-256-GCM: profile name, date of birth and year review intro; report title, note, narrative, translations, doctor questions and error; episode name, note and summary; finding title and body; file names; assistant question and answer. Each user has one data key in `user_keys`, wrapped by the master key `DATA_KEY_V1`. Marker values, units, ranges, statuses, scores, lab names and dates stay plaintext.

Migration `0032_encrypt_columns` adds `user_keys` and changes JSON and date columns to text. It needs `0031_job_owner` of MEDI-167 first. The API before MEDI-166 cannot read the summary of an episode from a text column, so its assistant answers fail until the new API runs. Do these steps in this order on `mediwise-prod`, one after the other:

1. Make the master key with `openssl rand -base64 32`. Put it in the password manager. Set it as `DATA_KEY_V1` on the Render service `mediwise-api`, without a deploy. Add the same line to `apps/api/.env.prod`. Never put it in the repository, a log, a ticket or a command line.
2. Apply migration `0032`. Its timestamp is later than `0031`, so Drizzle applies it after `0031` also on a database that already has `0031`.
3. Deploy the API and the web at once. From now on, every write to an encrypted column is ciphertext. A row written before stays plaintext and the API still reads it.
4. Encrypt the existing rows:

   ```sh
   cd apps/api
   (set -a; . ./.env.prod; set +a; pnpm db:encrypt-backfill)
   ```

   It encrypts 500 rows at a time and logs one line for each table with the number of rows. It skips each value that is already ciphertext, so you can run it again after a failure. The command reads no `.env` file. If `.env.prod` has no `DATA_KEY_V1`, it stops at the start.

5. Make sure that no plaintext is left:

   ```sh
   (set -a; . ./.env.prod; set +a; pnpm db:encrypt-backfill count)
   ```

   Each line must end in `=0`, and the command must exit 0. It exits 1 while a plaintext value is left. Then run step 4 again.

Do the same steps on `mediwise-dev` with its own key. Do not use the key of `mediwise-prod`.

To rotate the master key:

1. Make a new key and set it as `DATA_KEY_V2` on Render and in `.env.prod`. Keep `DATA_KEY_V1`. Deploy.
2. Run `(set -a; . ./.env.prod; set +a; pnpm db:rewrap-keys)`. It wraps each user key again with `DATA_KEY_V2` and logs the number of keys. It changes no encrypted row. It refuses to run without `DATA_KEY_V2`. Run it again until it logs 0.
3. Remove `DATA_KEY_V1` only after step 2 logs 0. The API starts with `DATA_KEY_V2` alone. A user key wrapped by a master key that the API does not have cannot be read. The API then answers 500 for that user and shows no data.

### Storage deletions

Apply migration `0033` before deploying the API so file deletions enter the retry queue. The first hourly sweep also deletes drafts older than 1 hour. It deletes failed reports only if they are older than 30 days and have no markers or studies. A job update for that report within the last 30 days restarts the waiting period.

### Unlinked billing records (0035)

Run this migration at a quiet time. It locks payment orders first, then the credit ledger. A data download takes the locks in the opposite order. If PostgreSQL aborts either operation, retry that operation.

1. Apply migration `0035_unlink_deleted_accounts`.
2. Deploy the API and the web at once. The old admin page cannot show a null account ID. From step 1 until the new web is live, the admin credits list can fail.
3. Wait for the old API instance to stop. Open the Supabase SQL editor as `postgres`. Manually rerun both `UPDATE` statements and the `DELETE` in `apps/api/src/db/migrations/0035_unlink_deleted_accounts.sql`, in file order. These statements are safe to repeat. Repeat this step after an API rollback and subsequent roll forward.

This query counts rows that still name an account without a sign-in. Run it in the Supabase SQL editor as `postgres`. Expect 0 in both rows.

```sql
select 'payment_orders' as t, count(*)
from payment_orders p
where p.user_id is not null
  and not exists (select 1 from auth.users u where u.id::text = p.user_id)
union all
select 'credits_ledger' as t, count(*)
from credits_ledger c
where c.user_id is not null
  and not exists (select 1 from auth.users u where u.id::text = c.user_id);
```

A count above 0 can indicate accounts deleted before the deletion log existed or accounts whose log entries expired. Repeating step 3 cannot clear those account IDs. The maintainer decides whether to clear them by hand. In `credits_ledger`, set `user_id` and `note` to null in the same statement.

### Read usage (0036)

Apply migration `0036_read_usage` before you deploy the API. It adds `read_usage` and a trigger on `jobs`, and drops nothing.

## Roll back

- Web: Cloudflare Pages, the project, Deployments. Open the last good production deploy, click the menu, Rollback to this deployment. This does not rebuild.
- API: Render, `mediwise-api`, Events. Open the last good deploy, click Rollback.
- Database: Drizzle has no down migrations. Write a new migration that reverses the change, then apply it. Before a risky migration, take a manual backup (see Backups).
- A rollback of the API does not undo a migration. Keep migrations additive, so the previous API version still runs on the new schema.
- Do not roll the API back to a version before MEDI-166 after its deploy (step 3 of "Field encryption"). From that deploy on, every write is ciphertext, and the old version cannot read it.

## Backups

`mediwise-prod` is on the Supabase Free plan (see `docs/DECISIONS.md`, Deploy). The Free plan has no automatic backup and no point-in-time recovery (PITR). The only backup is the manual dump below.

| Plan | Database backup | Restore window |
|---|---|---|
| Free (now) | None. Take the manual dump below. | The age of the last manual dump. |
| Pro | Daily, kept 7 days. Supabase, Database, Backups. | Back to the last daily backup. |
| Pro with the PITR add-on | Continuous. | Any second in the PITR period. |

No plan backs up the files in the `reports` storage bucket. A database restore gives `report_files` rows with no file when a file was deleted after the backup.

### Manual dump (Free plan)

Take a dump before each risky migration and on the first day of each month.

1. Add `MEDIWISE_PROD_DB_URL` to the env-vault once. The value is the Session pooler URI (port 5432) of the `postgres` role: Supabase, `mediwise-prod`, Connect, Session pooler.
2. Make sure that Docker runs. The Supabase CLI runs `pg_dump` in a container.
3. Run the three dumps from an empty folder outside the repository:

   ```sh
   ~/.claude/scripts/with-env.sh sh -c 'supabase db dump --db-url "$MEDIWISE_PROD_DB_URL" -f roles.sql --role-only'
   ~/.claude/scripts/with-env.sh sh -c 'supabase db dump --db-url "$MEDIWISE_PROD_DB_URL" -f schema.sql'
   ~/.claude/scripts/with-env.sh sh -c 'supabase db dump --db-url "$MEDIWISE_PROD_DB_URL" -f data.sql --use-copy --data-only'
   ```

4. Make sure that each file is not empty: `wc -l roles.sql schema.sql data.sql`.
5. Store the folder on an encrypted disk. The dump holds every report value and every email address. Never commit it and never upload it to a shared drive.
6. Delete dumps older than 3 months.

The runner loads the value into the command only. Never put the URI in the command text, because the shell history keeps it.

### Quarterly restore drill

Do the drill in the first week of January, April, July and October. Restore into a throwaway local Supabase project. Never restore into `mediwise-prod` and never into the e2e stack in `apps/e2e`, which other workspaces share.

- [ ] Take a fresh manual dump (Free plan), or download the newest daily backup (Pro).
- [ ] Make an empty folder `restore-drill` outside the repository. Run `supabase init` in it.
- [ ] In `restore-drill/supabase/config.toml`, add 1000 to each port, so the project does not collide with the e2e stack.
- [ ] Run `supabase start` in `restore-drill`.
- [ ] Restore the dump with the `psql` of the database container (this Mac has no `psql`):

   ```sh
   cat roles.sql schema.sql <(echo 'set session_replication_role = replica;') data.sql \
     | docker exec -i supabase_db_restore-drill psql -U postgres -d postgres --single-transaction -v ON_ERROR_STOP=1
   ```

- [ ] Make sure that the command ends with `COMMIT` and no `ERROR` line.
- [ ] Count the rows of `profiles`, `reports`, `report_files` and `jobs`. Compare them with the same counts in `mediwise-prod` at the dump time.
- [ ] Read one report with its markers in the local database.
- [ ] Write down the date, the dump size, the restore time and each problem in the private operations log.
- [ ] Run `supabase stop --no-backup` in `restore-drill`. Delete the folder and the dump files of the drill.

When the project moves to Pro, replace the manual dump with the daily backup and keep the drill.

## One-off commands

Run these from `apps/api` with the target environment loaded.

| Command | What it does |
|---|---|
| `pnpm db:reread-reports` | See [Before a re-read](#before-a-re-read). The command reads `done` reports again with Claude. The command does not read a report again if one of its `process_report` jobs is unfinished. It also does not read a report again if its latest job failed. It logs the error and counts the report as failed for this run. It classifies the pages of every file again (one Haiku call per file) and stores the new classes. Add `--keep-classes` to use the stored classes. One Claude extraction and one narrative call per report. A report that fails stays `done` with its old results. |
| `pnpm db:backfill-titles` | Sets the title of every `done` report from the title rule: the dates, then the blood panel and the study types. It does not change a title that the user wrote. It makes no Claude call. |
| `pnpm db:claim-dev-data <user-id>` | Moves every profile of `DEV_USER_ID` to a Supabase user, and encrypts the moved text again with the key of that user. Dev only. |
| `pnpm db:encrypt-backfill` | Encrypts each plaintext value of the encrypted columns, 500 rows at a time. It skips values that are already ciphertext. Add `count` to only count the plaintext values left. It exits 1 while a value is left. It reads no `.env` file. |
| `pnpm db:rewrap-keys` | Wraps each user key again with `DATA_KEY_V2`. It changes no encrypted row. It refuses to run without `DATA_KEY_V2`. It reads no `.env` file. |

### Before a re-read

A re-read counts toward the monthly cap. The command does not check the cap. A large run can pause user reads until the next month or until you increase the cap.

First, update or stop each local API that runs an old build with `RUN_WORKER=true` on this database.

After a deploy, wait for the old Render instance to log `worker stopped`.

Workers on the current build can stay on. A late attempt that fails cannot return the credit for a read that a newer attempt completed.

## Logs

- API: Render, `mediwise-api`, Logs. Every request log line starts with `[<request id>]`. The API returns the same id in the `X-Request-Id` response header, so a user report can be matched to its log lines.
- Worker lines start with `worker job=<id>` or `process_report report=<id>`.
- A share token never appears in a log line. The logger writes `/share/***` in its place.
- An unknown error is logged as its name and the first 500 characters of its message. Production logs have no stack trace. Run the API with `NODE_ENV=development` to see the stack.
- Web: the build and deploy logs are in GitHub, Actions, `deploy-web`. Cloudflare has no build or runtime logs, because the pages are static. `npx wrangler pages deployment list --project-name mediwise` lists the deploys.

## Production limits in the API

- Security headers on every response (`hono/secure-headers`), with `Content-Security-Policy: default-src 'none'; frame-ancestors 'none'` and HSTS for one year. See Security headers.
- Request body limit of 100 KB. Files go to Supabase Storage through signed URLs, so the API receives JSON only.
- `POST /reports`: 10 per hour per user. The 11th answers 429 with `Retry-After`.
- `GET /share/:token` allows 60 views per hour per IPv4 address or IPv6 /64 prefix. A `HEAD` request counts as a view. The API reads the IP from `CF-Connecting-IP`. Requests with a missing or blank header share one `unknown` count. If the header is absent in production, all share views share a single limit of 60 per hour. The 256-bit token keeps a link secret.
- `DELETE /me` and `GET /me/export` each allow 5 requests per hour per user. A `HEAD /me/export` request also counts toward the export limit.
- Each rate limit counts in the memory of one API process. Each limit keeps at most 10,000 keys and drops the longest idle key first. A restart resets the counts. With more than one instance, each instance counts on its own, so the real limit is the number of instances times the limit. Move the counts to Postgres before you add a second instance.
- Each API process keeps a paid call queue for each account in memory. With multiple instances, one account can run paid calls in parallel and exceed the monthly cap by more. Add a database lock before you add a second instance.
- CORS allows the origins in `CORS_ORIGINS` only.

## Security headers

Cloudflare Pages reads the web headers from `_headers`. The API sets its own.

| Header | Web (`apps/web/public/_headers`) | API (`apps/api/src/app.ts`) |
|---|---|---|
| `Content-Security-Policy` | `default-src 'self'`, plus the API, Supabase and Cashfree origins | `default-src 'none'; frame-ancestors 'none'` |
| `Strict-Transport-Security` | `max-age=31536000; includeSubDomains` | same |
| `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy` | `nosniff`, `DENY`, `strict-origin-when-cross-origin`, camera, microphone and geolocation off | `hono/secure-headers` defaults |

Rules for a change:

- The web CSP names the production API (`https://mediwise-api-ij2v.onrender.com`) and Supabase (`https://adnvhcharmqykmlyrepq.supabase.co`) origins. If either origin changes, change `apps/web/public/_headers` in the same deploy, or the browser blocks every API call.
- Cashfree needs `https://sdk.cashfree.com` in `script-src`, `api.cashfree.com` and `sandbox.cashfree.com` in `connect-src`, and five Cashfree hosts in `frame-src` for the checkout modal (Cashfree's CSP list).
- The inline theme script in `apps/web/index.html` is allowed by its SHA-256. After you change that script, put the new hash in `_headers`. `apps/web/src/config/headers.test.ts` fails until you do.
- Camera off does not stop photo upload on a phone. The file input opens the system camera, which needs no permission from the page.

Check a local build. Wrangler serves the build with its `_headers`, as Cloudflare Pages does:

```sh
pnpm turbo run build --filter @mediwise/web
npx wrangler pages dev apps/web/dist --port 8888
curl -sI http://localhost:8888/ | grep -iE 'content-security|strict-transport|x-content-type|x-frame|referrer-policy|permissions-policy'
```

Run `curl` in a second terminal. It prints six headers. Open the page in a browser. The console must show no `Content-Security-Policy` error.

Check the API, local or production:

```sh
curl -sI http://localhost:3001/health | grep -iE 'content-security|strict-transport'
curl -sI https://mediwise-api-ij2v.onrender.com/health | grep -iE 'content-security|strict-transport'
```

Check a deploy:

```sh
curl -sI https://app.mediwise.theyashgupta.me/ | grep -iE 'content-security|strict-transport|x-frame'
```

Then enter the app URL at securityheaders.com. The grade must be A or better.

## Report credits

Each read uses one credit. A new account has 0 credits. To give credits, run this from a checkout with the production `apps/api/.env`:

1. `pnpm --filter @mediwise/api credits:grant <email> <n> <reason>`. Example: `credits:grant asha@example.com 5 beta tester`.
2. Read the log line. It shows the user id and the number of credits.

To see this month's Claude spend, call `GET /admin/spend` with the access token of the `ADMIN_USER_ID` account. The response also has `purchases` (orders paid this month) and `revenuePaise` (their amounts in paise, before refunds).

## Operator page

Sign in as the `ADMIN_USER_ID` account and open `/admin`.

Access rule:

- Only the `ADMIN_USER_ID` account can open the page and call its API.
- When `ADMIN_USER_ID` is empty, or the user is a different account, every `/admin` API route answers 404 and the web shows the not found page.
- The navigation has no link to `/admin`.

Content:

- The page shows the credit history from `credits_ledger`, in two sections. "Report credits" shows credits granted, credits bought, report credits used, report credits returned and payments refunded. "Question packs" shows question packs bought and questions used.
- Each section shows the total per kind and a table of the 200 newest events: date, user id, profile count of the user, kind, credit change and amount.
- Use "From" and "To" to filter by UTC day. Both days are included. Click a user id to show only that user.
- Every amount is in rupees. The page shows no Claude spend and no cost per read.
- Failed reads show the date, the start of the report id and an error class. They show no title, lab, profile name or error text.
- "Re-read" calls `POST /admin/reports/:id/retry`. Like an owner's retry, it queues the report again and uses one of the owner's credits. With `CLAUDE_HARD_STOP=true`, the API returns 503 and leaves the report failed without queuing a job or charging a credit.

The worker checks every 15 minutes. It logs `alert kind=spend` at 80% of the monthly cap or more. It logs `alert kind=queue` when a job waits more than 30 minutes. Only the worker log shows these warnings. The worker sends no email.

The scheduled Keep-alive workflow checks `GET /health/reads` twice a day. GitHub emails the maintainer if the run fails. An abandoned read or a database error gives a 503 response. Each API process caches successful database answers for five minutes. If the query fails, the API logs the error name and retries the query on the next request. The response contains no report IDs or counts. Render still checks `/health`.

### Return a held credit

If the API reads check fails, check the worker log. If you see no abandoned reads, check the database connection. Allow 15 minutes for the next worker check.

Look in the worker log for `alert kind=abandoned reports=<count> ids=...`. The newest read job failed, but the report is still queued, processing or paused. The report may still hold a credit. The log shows only the first 10 report IDs.

1. Sign in to the web app with the `ADMIN_USER_ID` account.
2. Open the Network tab in the browser developer tools.
3. Reload `/admin`.
4. Select the `GET /admin/failed-reports` request.
5. Set `API_URL` to the request URL without `/admin/failed-reports`.
6. Copy the Supabase access token after `Bearer ` in the `Authorization` request header.
7. Set `ADMIN_TOKEN` to that token in your shell.
8. Set `REPORT_ID` to one ID from the log.
9. Run this command.

```sh
curl -i -X POST -H "Authorization: Bearer $ADMIN_TOKEN" "$API_URL/admin/reports/$REPORT_ID/release"
```

A 204 response means the API marked the report as failed. The API returns the credit only if the report still holds it. A second release or a newer retry gives a 404 response.

Repeat steps 8 and 9 for each remaining ID in the log. The next worker check shows up to 10 more IDs. Wait five minutes after the last release. Check `GET /health/reads` again for a 200 response.

## Payments (Cashfree)

Users buy report credits through Cashfree Payment Gateway. The packs and prices are in `paymentPacks` in `packages/shared/src/index.ts`. The API reads them through `apps/api/src/modules/payments/payments.config.ts`, and the web app reads the same list. The API takes the amount from that list, never from the web.

The policy pages `/terms`, `/privacy`, `/refunds` and `/contact` are public. Cashfree checks them before it approves the account. The text of the four pages comes from the CMS (see Web legal pages (MEDI-194)). The web build writes it to `apps/web/content/legal.en.json`. To change the text, edit the page in the CMS and publish it. The `contact` object in `packages/shared/src/index.ts` holds brand, company (Codegenix), proprietor, email and phone for the app footer. It does not change the policy pages. When you change a value, change it in the CMS and in the `contact` object. Deploy the API and the web app. In `theyashgupta/mediwise-site`, run `pnpm sync <path to a built checkout of this repository>`. Commit and push the changes there so the website shows the same values. Each of the four pages shows the business name, the proprietor, the email and the phone. No page shows a postal address or a GSTIN. The footers of the app and the policy pages, and the auth emails in `supabase/templates`, show the line "MediWise is a brand of Codegenix."

The web CSP in `apps/web/public/_headers` names the Cashfree hosts. `form-action` must name `https://sandbox.cashfree.com` and `https://api.cashfree.com`, because the checkout sends a form to one of them. Without them the checkout opens empty.

### Before you merge MEDI-33

Apply migrations `0013_payment_orders` and `0014_one_purchase_per_order` to `mediwise-prod` before you deploy this code. Do this also when payments stay off. Every insert into `credits_ledger` names the new columns, so without `0013` each report read fails. Use the steps in Database migrations.

### Payments go-live checklist

Do the steps in this order. Do not set a flag to `true` before step 6 is complete.

1. Policy pages. Open `/terms`, `/privacy`, `/refunds` and `/contact` on `https://app.mediwise.theyashgupta.me`. Make sure that the contact page shows the legal name of the proprietor, the email and the phone in the +91 form. Make sure that no square brackets show. No page shows a postal address. If Cashfree asks for one, add it to the contact page in the CMS and publish it.
2. Prices. The packs are 1 credit for 4900 paise, 5 credits for 19900 and 20 credits for 59900. The credits page shows ₹49, ₹199 and ₹599 from the same list. To change a price, edit `paymentPacks` in `packages/shared/src/index.ts` and deploy the API and the web app. In `theyashgupta/mediwise-site`, run `pnpm sync <path to a built checkout of this repository>`. Commit and push the changes there so the website shows the same values.
3. Production keys. In the Cashfree production dashboard, go to Developers, API Keys. On `mediwise-api` in Render, set these variables:
   - `CASHFREE_APP_ID`: the production app id.
   - `CASHFREE_SECRET_KEY`: the production secret key.
   - `CASHFREE_ENV`: `production`.
   - `PAYMENTS_WEBHOOK_URL`: `https://mediwise-api-ij2v.onrender.com/payments/webhook`.
4. Webhook registration. In the Cashfree production dashboard:
   1. Go to Developers, then Webhooks.
   2. Add the URL `https://mediwise-api-ij2v.onrender.com/payments/webhook`.
   3. Select the payment success event and the refund event.
   4. Save.

   Without this step, a refund does not remove credits. `PAYMENTS_WEBHOOK_URL` sends payment events only.
5. Checkout name. In the Cashfree production dashboard, set the business name and the logo that the checkout shows. The sandbox checkout shows "Business Name" and the letter B. The checkout also shows the phone +91 9999999999, because MediWise sends one placeholder phone with each order.
6. Database. Make sure that `0013` and `0014` are on `mediwise-prod` (see Before you merge MEDI-33).
7. API flag. On `mediwise-api` in Render, set `PAYMENTS_ENABLED=true`. Restart the service.
8. Web flag. In GitHub, Settings, Secrets and variables, Actions, Variables, set `VITE_PAYMENTS_ENABLED` to `true` and `VITE_CASHFREE_MODE` to `production`. Run the deploy again: Actions, `deploy-web`, Run workflow.
9. Check. Sign in on `https://app.mediwise.theyashgupta.me/credits`. Buy the 1-credit pack with a real payment. Make sure that the browser console shows no Content Security Policy error. Make sure that the balance increases by 1. Refund the payment in the Cashfree dashboard. Make sure that the balance decreases by 1. Call `GET /admin/spend` and make sure that `purchases` is 1.

To turn off payments, set both flags to `false`. A payment that arrives while the API flag is `false` gets a 404. Cashfree retries it 3 times in about 45 minutes and then stops. Give those credits with `credits:grant`.

A refund: refund the payment in the Cashfree dashboard. The refund webhook removes the refunded credits from the balance. A partial refund removes its share of the pack, rounded.
