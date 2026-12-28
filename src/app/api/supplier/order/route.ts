import { parseInput } from "@/lib/errors";
import { assertSameOrigin } from "@/lib/origin";
import { handleRoute } from "@/lib/route";
import { supplierLookupSchema } from "@/modules/purchasing/supplier-order";
import { limitSupplierRequests } from "@/modules/purchasing/supplier-rate-limit";
import { getSupplierOrder } from "@/modules/purchasing/supplier-reply";

/** Public: the token in the body takes the place of a session. */
export const POST = handleRoute(async (request) => {
  assertSameOrigin(request);
  await limitSupplierRequests(request);
  const body: unknown = await request.json().catch(() => null);

  const { token } = parseInput(supplierLookupSchema, body);
  return Response.json(await getSupplierOrder(token), {
    headers: { "Cache-Control": "no-store" },
  });
});
