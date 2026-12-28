import "server-only";
import { env } from "./env";
import { AppError } from "./errors";
import { safeEqual } from "./safe-equal";

/** Refuses every request while CRON_SECRET is not set. */
export function assertCronSecret(request: Request) {
  const sent = request.headers.get("authorization") ?? "";
  if (!env.CRON_SECRET || !safeEqual(sent, `Bearer ${env.CRON_SECRET}`)) {
    throw new AppError(401, "UNAUTHENTICATED", "The secret is missing or wrong.");
  }
}
