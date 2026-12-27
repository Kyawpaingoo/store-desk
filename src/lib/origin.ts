import "server-only";
import { env } from "./env";
import { AppError } from "./errors";

const appOrigin = new URL(env.BETTER_AUTH_URL).origin;

export function assertSameOrigin(request: Request) {
  if (request.headers.get("origin") !== appOrigin) {
    throw new AppError(
      403,
      "INVALID_ORIGIN",
      "This request did not come from StockDesk.",
    );
  }
}
