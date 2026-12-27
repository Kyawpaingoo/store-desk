export function testEnv(databaseUrl: string, appUrl: string) {
  return {
    DATABASE_URL: databaseUrl,
    DIRECT_URL: databaseUrl,
    BETTER_AUTH_SECRET: "test-only-secret-with-32-characters",
    BETTER_AUTH_URL: appUrl,
    CRON_SECRET: "test-only-cron-secret-with-32-chars",
    DEMO_MODE: "false",
    // Empty values stop real credentials in .env.local from reaching a test run.
    SHOPIFY_STORE_DOMAIN: "",
    SHOPIFY_CLIENT_ID: "",
    SHOPIFY_CLIENT_SECRET: "",
    SHOPIFY_API_VERSION: "",
    SENTRY_DSN: "",
  };
}
