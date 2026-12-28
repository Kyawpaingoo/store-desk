import { parseInput } from "@/lib/errors";
import { assertSameOrigin } from "@/lib/origin";
import { handleRoute } from "@/lib/route";
import { requireRole } from "@/lib/session";
import { newFxRateSchema } from "@/modules/purchasing/fx-rate";
import { addFxRate } from "@/modules/purchasing/fx-rate-write";

export const POST = handleRoute(async (request) => {
  const { user } = await requireRole("manager");
  assertSameOrigin(request);
  const body: unknown = await request.json().catch(() => null);

  const rate = await addFxRate(user, parseInput(newFxRateSchema, body));
  return Response.json(rate, {
    status: 201,
    headers: { "Cache-Control": "no-store" },
  });
});
