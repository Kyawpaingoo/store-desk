import { z } from "zod";

const secret = z.string().min(32, "must be at least 32 characters");
const postgresUrl = z.url({
  protocol: /^postgres(ql)?$/,
  error: "must be a PostgreSQL URL",
});

const envSchema = z.object({
  DATABASE_URL: postgresUrl,
  DIRECT_URL: postgresUrl,
  BETTER_AUTH_SECRET: secret,
  BETTER_AUTH_URL: z.url({
    protocol: /^https?$/,
    error: "must be an http or https URL",
  }),
  CRON_SECRET: secret,
  DEMO_MODE: z
    .enum(["true", "false"], { error: 'must be "true" or "false"' })
    .default("false")
    .transform((value) => value === "true"),
  SHOPIFY_STORE_DOMAIN: z
    .string()
    .regex(
      /^[a-z0-9][a-z0-9-]*\.myshopify\.com$/,
      "must be a myshopify.com domain",
    )
    .optional(),
  SHOPIFY_CLIENT_ID: z.string().optional(),
  SHOPIFY_CLIENT_SECRET: z.string().optional(),
  SHOPIFY_API_VERSION: z
    .literal("2026-10", { error: 'must be "2026-10"' })
    .optional(),
  SENTRY_DSN: z.url({ error: "must be a URL" }).optional(),
});

const REQUIRED_WHEN_DEPLOYED = [
  "SHOPIFY_STORE_DOMAIN",
  "SHOPIFY_CLIENT_ID",
  "SHOPIFY_CLIENT_SECRET",
  "SHOPIFY_API_VERSION",
  "SENTRY_DSN",
] as const;

const LOOPBACK_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"]);

export type Env = z.infer<typeof envSchema>;

export function parseEnv(source: Record<string, string | undefined>): Env {
  // A copied .env.example leaves variables present but empty.
  const values = Object.fromEntries(
    Object.entries(source).filter(([, value]) => value !== ""),
  );

  const problems = new Map<string, string>();
  const result = envSchema.safeParse(values);

  for (const issue of result.error?.issues ?? []) {
    const name = String(issue.path[0]);
    problems.set(
      name,
      values[name] === undefined ? "is missing" : issue.message,
    );
  }

  // `next start` on a developer machine is also NODE_ENV=production, so a loopback
  // address is exempt there. Vercel sets VERCEL, and nothing is exempt on Vercel.
  const onVercel = values.VERCEL !== undefined;
  const loopback = isLoopback(values.BETTER_AUTH_URL);

  if (onVercel || (values.NODE_ENV === "production" && !loopback)) {
    for (const name of REQUIRED_WHEN_DEPLOYED) {
      if (values[name] === undefined) problems.set(name, "is missing");
    }
    if (loopback) {
      problems.set("BETTER_AUTH_URL", "must be the public address");
    } else if (values.BETTER_AUTH_URL?.startsWith("http://")) {
      problems.set("BETTER_AUTH_URL", "must use https");
    }
  }

  if (!result.success || problems.size > 0) {
    const details = [...problems]
      .map(([name, problem]) => `${name} ${problem}`)
      .join("; ");
    throw new Error(`Invalid environment: ${details}`);
  }

  return result.data;
}

function isLoopback(url: string | undefined) {
  return (
    url !== undefined &&
    URL.canParse(url) &&
    LOOPBACK_HOSTS.has(new URL(url).hostname)
  );
}
