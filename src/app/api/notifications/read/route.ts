import { parseInput } from "@/lib/errors";
import { assertSameOrigin } from "@/lib/origin";
import { handleRoute } from "@/lib/route";
import { requireSession } from "@/lib/session";
import { readNotificationsSchema } from "@/modules/activity/notification";
import { markNotificationsRead } from "@/modules/activity/notifications";

export const POST = handleRoute(async (request) => {
  const { user } = await requireSession();
  assertSameOrigin(request);
  const body: unknown = await request.json().catch(() => null);

  const input = parseInput(readNotificationsSchema, body);
  return Response.json(await markNotificationsRead(user.id, input), {
    headers: { "Cache-Control": "no-store" },
  });
});
