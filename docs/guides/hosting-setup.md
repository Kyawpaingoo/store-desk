# Hosting setup guide

Needed before the first deployment, not for local development. Menu names on these sites may differ slightly from the text here.

Staging and production never share a database, store, app or secret.

## 1. GitHub

1. Create an empty **public** repository, with no README or licence.
2. Ask Claude to connect and push the `main` branch.
3. In the repository settings, create two environments: `staging` and `production`.
4. On `production`, add yourself as a required reviewer. This is the manual approval step.
5. Protect `main` so that changes need a pull request with passing checks.

**Check:** the CI workflow runs on a test pull request.

## 2. Neon

1. Create two projects, `stockdesk-staging` and `stockdesk-production`, in the region closest to your Vercel function region.
2. For each, copy two connection strings:

   | Variable | Neon connection string |
   | --- | --- |
   | `DATABASE_URL` | Pooled. The host contains `-pooler` |
   | `DIRECT_URL` | Direct, with pooling turned off |

3. In both strings, change `sslmode=require` to `sslmode=verify-full`. The database driver is about to make `require` weaker.
4. Do not put these strings in `.env.local`. That file is for the local Docker database. The Neon strings go into Vercel and GitHub in parts 3 and 5.

**Check:** each project has its own two strings, saved in your password manager.

## 3. Vercel

1. Create two projects from the same GitHub repository, one for staging and one for production.
2. Turn off automatic Git deployments in both. GitHub Actions deploys, so that migrations run first.
3. Add every variable from `.env.example` to each project, with that environment's own values.
4. Make a separate `BETTER_AUTH_SECRET` and `CRON_SECRET` for each. This prints a random value:

   ```powershell
   node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"
   ```

5. Create a Vercel access token for GitHub Actions.

**Check:** both projects list the same variable names with different values.

## 4. Sentry

1. Create one Next.js project.
2. Copy its DSN into `SENTRY_DSN` in both Vercel projects. The app labels events as staging or production.

**Check:** the project exists and is waiting for its first event.

## 5. GitHub secrets

The deployment workflow is written in build step 10. It will list the exact secret names to add to each GitHub environment, including the Vercel token, `DIRECT_URL` and `CRON_SECRET`.

## Limits to know

- Vercel Hobby is for personal, non-commercial use, and functions stop after 300 seconds.
- Scheduled GitHub workflows can start late, and may be switched off in public repositories after 60 days without activity.
- Free database plans keep a short restore history. Check Neon's current limit before relying on it.
