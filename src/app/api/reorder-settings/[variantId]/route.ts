import { z } from "zod";
import { parseInput } from "@/lib/errors";
import { assertSameOrigin } from "@/lib/origin";
import { handleRoute } from "@/lib/route";
import { requireRole } from "@/lib/session";
import { reorderSettingSchema } from "@/modules/purchasing/reorder-setting";
import { saveReorderSetting } from "@/modules/purchasing/reorder-setting-write";

const paramsSchema = z.object({
  variantId: z.uuid("This is not a variant ID."),
});

export const PATCH = handleRoute(
  async (
    request,
    { params }: RouteContext<"/api/reorder-settings/[variantId]">,
  ) => {
    const { user } = await requireRole("manager");
    assertSameOrigin(request);
    const { variantId } = parseInput(paramsSchema, await params);
    const body: unknown = await request.json().catch(() => null);

    const saved = await saveReorderSetting(
      user,
      variantId,
      parseInput(reorderSettingSchema, body),
    );
    return Response.json(saved, { headers: { "Cache-Control": "no-store" } });
  },
);
