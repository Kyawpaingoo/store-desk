import "server-only";
import { createHash, timingSafeEqual } from "node:crypto";

/** Takes the same time wherever the two differ, so a secret cannot be guessed piece by piece. */
export function safeEqual(left: string, right: string) {
  return timingSafeEqual(digest(left), digest(right));
}

function digest(value: string) {
  return createHash("sha256").update(value).digest();
}
