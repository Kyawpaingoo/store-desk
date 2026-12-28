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

[vercel.json](../../vercel.json) already sets the build command, the Singapore region and "deploy `main` only". Do not set these in the dashboard. Each build first runs the database migrations.

1. Create one project from the GitHub repository.
2. Open **Settings → Environment Variables**. You can paste a whole `.env` file into the first name field. Choose the Production environment.

   | Variable | Value |
   | --- | --- |
   | `DATABASE_URL`, `DIRECT_URL` | The two Neon strings from part 1 |
   | `BETTER_AUTH_SECRET` | A new random value, see below |
   | `BETTER_AUTH_URL` | The project's production address, such as `https://your-project.vercel.app`, with no slash at the end |
   | `SHOPIFY_STORE_DOMAIN` | Such as `your-store.myshopify.com`, without `https://` |
   | `SHOPIFY_CLIENT_ID`, `SHOPIFY_CLIENT_SECRET` | The same values as in `.env.local` |
   | `SHOPIFY_API_VERSION` | `2026-10` |

   Leave out `POSTGRES_PASSWORD`. This prints a random value:

   ```powershell
   node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"
   ```

3. Open **Deployments** and redeploy the newest one. Variables only reach new deployments.

**Check:** the deployment succeeds and `/api/health` answers.

If the build stops with `Invalid environment`, the message names each variable that is missing or wrong.

Then create your account in the Neon database. This reads the git-ignored `.env.prod` instead of `.env.local`, and asks for a password:

```powershell
bun --env-file=.env.prod --conditions=react-server scripts/create-user.ts --email you@example.com --name "Your Name" --role manager
```

Sign in at the public address, open **Settings** and import the catalogue.

After this, every push to `main` goes live. Errors are in the project's **Logs** page.

## 3. Daily stock correction

Built in step 9. It will need `CRON_SECRET`, another new random value, in Vercel. GitHub needs the same value and the public address as repository secrets.

## Limits to know

- Vercel Hobby is for personal, non-commercial use, and functions stop after 300 seconds.
- Scheduled GitHub workflows can start late, and may be switched off in public repositories after 60 days without activity.
- Free database plans keep a short restore history. Check Neon's current limit before relying on it.
