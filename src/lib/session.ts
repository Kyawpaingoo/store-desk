import "server-only";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import type { Role } from "@/db/generated/enums";
import { auth } from "./auth";
import { AppError } from "./errors";
import { requestContext } from "./request-context";
import { requestIdFrom } from "./request-id";

export const getSession = cache(async () => {
  const requestHeaders = await headers();
  return requestContext.run({ requestId: requestIdFrom(requestHeaders) }, () =>
    auth.api.getSession({ headers: requestHeaders }),
  );
});

export async function requireSession() {
  const session = await getSession();
  if (!session) {
    throw new AppError(401, "UNAUTHENTICATED", "Sign in to continue.");
  }
  return session;
}

export async function requireRole(role: Role) {
  const session = await requireSession();
  if (session.user.role !== role) {
    throw new AppError(
      403,
      "FORBIDDEN",
      "You do not have permission to do this.",
    );
  }
  return session;
}

export async function requirePageSession() {
  const session = await getSession();
  if (!session) redirect("/sign-in");
  return session;
}
