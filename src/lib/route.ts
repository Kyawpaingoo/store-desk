import "server-only";
import { unstable_rethrow } from "next/navigation";
import { AppError } from "./errors";
import { logger } from "./logger";
import { requestContext } from "./request-context";
import { requestIdFrom } from "./request-id";

export function handleRoute<Args extends unknown[]>(
  handler: (request: Request, ...args: Args) => Promise<Response>,
) {
  return (request: Request, ...args: Args) =>
    requestContext.run(
      { requestId: requestIdFrom(request.headers) },
      async () => {
        try {
          return await handler(request, ...args);
        } catch (error) {
          unstable_rethrow(error);
          if (error instanceof AppError) return error.toResponse();

          logger.error("Unhandled route error", {
            method: request.method,
            error,
          });
          return new AppError(
            500,
            "INTERNAL_ERROR",
            "Something went wrong. Try again.",
          ).toResponse();
        }
      },
    );
}
