import "server-only";
import { AsyncLocalStorage } from "node:async_hooks";

// Lets libraries that log through our logger, such as Better Auth, include the request ID.
export const requestContext = new AsyncLocalStorage<{ requestId: string }>();
