import { parseInput } from "@/lib/errors";
import { assertSameOrigin } from "@/lib/origin";
import { handleRoute } from "@/lib/route";
import { supplierReplySchema } from "@/modules/purchasing/supplier-order";
import { limitSupplierRequests } from "@/modules/purchasing/supplier-rate-limit";
import { replyToOrder } from "@/modules/purchasing/supplier-reply";

/** Public: the token in the body takes the place of a session. */
export const POST = handleRoute(async (request) => {
  assertSameOrigin(request);
  await limitSupplierRequests(request);
  const body: unknown = await request.json().catch(() => null);

  const reply = parseInput(supplierReplySchema, body);
  return Response.json(await replyToOrder(reply), {
    headers: { "Cache-Control": "no-store" },
  });
});
