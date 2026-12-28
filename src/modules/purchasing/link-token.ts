import "server-only";
import { createHash, randomBytes } from "node:crypto";

const TOKEN_BYTES = 32;
const TOKEN = /^[\w-]{43}$/;

export function createToken() {
  return randomBytes(TOKEN_BYTES).toString("base64url");
}

/** The only form that is stored. Null for text that cannot be a token. */
export function hashToken(token: string) {
  return TOKEN.test(token)
    ? createHash("sha256").update(token).digest("hex")
    : null;
}
