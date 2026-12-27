import { z } from "zod";
import { auth } from "@/lib/auth";
import { AppError, errorResponse } from "@/lib/errors";
import { assertSameOrigin } from "@/lib/origin";
import { handleRoute } from "@/lib/route";

// Better Auth also serves account self-service routes, such as changing a password.
// StockDesk has no such feature, and visitors share the demo accounts.
const ALLOWED_PATHS = new Set(["sign-in/email", "sign-out"]);

const authErrorSchema = z.object({
  code: z.string().optional(),
  message: z.string(),
});

export const POST = handleRoute(
  async (request, { params }: RouteContext<"/api/auth/[...all]">) => {
    const { all } = await params;
    if (!ALLOWED_PATHS.has(all.join("/"))) {
      throw new AppError(404, "NOT_FOUND", "This address does not exist.");
    }
    assertSameOrigin(request);
    return toAppResponse(await auth.handler(request));
  },
);

async function toAppResponse(response: Response) {
  const { status } = response;
  const headers = new Headers(response.headers);
  headers.delete("Content-Length");

  if (response.ok) {
    // The sign-in body repeats the session token, which belongs only in the HttpOnly cookie.
    return Response.json({ success: true }, { status, headers });
  }

  const body = authErrorSchema.safeParse(
    await response.json().catch(() => null),
  );
  const fallbackCode = status === 429 ? "RATE_LIMITED" : "AUTH_FAILED";

  return errorResponse(
    status,
    status < 500 && body.success
      ? {
          code: body.data.code ?? fallbackCode,
          message: body.data.message,
          fields: {},
        }
      : {
          code: fallbackCode,
          message: "Something went wrong. Try again.",
          fields: {},
        },
    headers,
  );
}
