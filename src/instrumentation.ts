import type { Instrumentation } from "next";

export async function register() {
  await import("./lib/env");
}

export const onRequestError: Instrumentation.onRequestError = async (
  error,
  request,
  context,
) => {
  const { logger } = await import("./lib/logger");
  const requestId = request.headers["x-request-id"];

  // The path can carry a supplier token, so only the route pattern is logged.
  logger.error("Request failed", {
    requestId: Array.isArray(requestId) ? requestId[0] : requestId,
    method: request.method,
    route: context.routePath,
    routeType: context.routeType,
    error,
  });
};
