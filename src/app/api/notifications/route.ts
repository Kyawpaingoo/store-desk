import { handleRoute } from "@/lib/route";
import { requireSession } from "@/lib/session";
import { listNotifications } from "@/modules/activity/notifications";

export const GET = handleRoute(async () => {
  const { user } = await requireSession();

  return Response.json(await listNotifications(user.id), {
    headers: { "Cache-Control": "no-store" },
  });
});
