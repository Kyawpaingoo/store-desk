import "server-only";
import { prisma } from "@/db/client";
import { AppError } from "@/lib/errors";

const WINDOW_MS = 60_000;
const MAX_REQUESTS = 30;
const KEY_PREFIX = "supplier-link|";
const MAX_IP_LENGTH = 64;

/**
 * Serverless instances share no memory, so the count is in the table that Better Auth uses too.
 * Better Auth deletes rows whose last_request is old. Here that column holds the end of the
 * window, so a row is never deleted while it still counts.
 */
export async function limitSupplierRequests(request: Request) {
  const key = KEY_PREFIX + clientIp(request);
  const now = Date.now();
  const end = now + WINDOW_MS;
  const [{ count }] = await prisma.$queryRaw<[{ count: number }]>`
    INSERT INTO rate_limits (key, count, last_request) VALUES (${key}, 1, ${end})
    ON CONFLICT (key) DO UPDATE SET
      count = CASE
        WHEN rate_limits.last_request <= ${now} THEN 1 ELSE rate_limits.count + 1
      END,
      last_request = CASE
        WHEN rate_limits.last_request <= ${now} THEN ${end}
        ELSE rate_limits.last_request
      END
    RETURNING count`;
  if (count > MAX_REQUESTS) {
    throw new AppError(
      429,
      "TOO_MANY_REQUESTS",
      "Too many requests. Wait a minute and try again.",
    );
  }
}

/** Vercel replaces this header, so a visitor cannot choose the address. */
function clientIp(request: Request) {
  const [ip] = (request.headers.get("x-forwarded-for") ?? "").split(",");
  return ip.trim().slice(0, MAX_IP_LENGTH) || "unknown";
}
