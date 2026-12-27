# Hosting setup guide

Needed before the first deployment, not for local development. Menu names on these sites may differ slightly from the text here.

There is one environment online: one Shopify store, one Neon database and one Vercel project. Your computer uses the local Docker database.

## 1. Neon

1. Use the project you already have.
2. Copy two connection strings:

   | Variable | Neon connection string |
   | --- | --- |
   | `DATABASE_URL` | Pooled. The host contains `-pooler` |
   | `DIRECT_URL` | Direct, with pooling turned off |

3. In both strings, change `sslmode=require` to `sslmode=verify-full`. The database driver is about to make `require` weaker.
4. Do not put these strings in `.env.local`. That file is for the local Docker database.

**Check:** both strings are saved in your password manager.

## 2. Vercel

1. Create one project from the GitHub repository, in the region closest to the database.
2. In the project settings, set the build command to `bun run db:deploy && bun run build`, so that migrations run before each new version.
3. Turn off deployments for branches other than `main`. They would use the same database.
4. Add the variables from `.env.example`, except `POSTGRES_PASSWORD`. Use the Neon strings, the store's Shopify values, and the public address as `BETTER_AUTH_URL`.
5. Make new values for `BETTER_AUTH_SECRET` and `CRON_SECRET`. This prints a random value:

   ```powershell
   node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"
   ```

**Check:** the deployment succeeds and `/api/health` answers.

After this, every push to `main` goes live. Errors are in the project's **Logs** page.

## 3. Daily stock correction

Built in step 9. It will need the public address and `CRON_SECRET` as GitHub repository secrets.

## Limits to know

- Vercel Hobby is for personal, non-commercial use, and functions stop after 300 seconds.
- Scheduled GitHub workflows can start late, and may be switched off in public repositories after 60 days without activity.
- Free database plans keep a short restore history. Check Neon's current limit before relying on it.
