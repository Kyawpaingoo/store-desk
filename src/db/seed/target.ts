export const GRID_DATABASE = "storedesk_grid";

const PROTOCOLS = new Set(["postgres:", "postgresql:"]);
const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"]);

export function gridDatabaseUrl(source: Record<string, string | undefined>) {
  if (!source.DIRECT_URL || !URL.canParse(source.DIRECT_URL)) {
    throw new Error("DIRECT_URL must be a PostgreSQL URL.");
  }

  const url = new URL(source.DIRECT_URL);
  // A prisma+postgres URL hides its real address inside the api_key parameter.
  if (!PROTOCOLS.has(url.protocol)) {
    throw new Error("DIRECT_URL must be a PostgreSQL URL.");
  }

  // PostgreSQL clients let these parameters replace the host in the URL.
  const hostOverridden =
    url.searchParams.has("host") || url.searchParams.has("hostaddr");
  const local = LOCAL_HOSTS.has(url.hostname) && !hostOverridden;

  if (!local && source.DEMO_MODE !== "true") {
    throw new Error(
      "DIRECT_URL is not a local database. Generated data is written to a remote host only when DEMO_MODE=true.",
    );
  }

  url.pathname = `/${GRID_DATABASE}`;
  return url.toString();
}
