import { parseInput } from "@/lib/errors";
import { assertSameOrigin } from "@/lib/origin";
import { handleRoute } from "@/lib/route";
import { requireRole } from "@/lib/session";
import {
  newSupplierSchema,
  supplierChangeSchema,
} from "@/modules/purchasing/supplier";
import {
  createSupplier,
  updateSupplier,
} from "@/modules/purchasing/supplier-write";

const NO_STORE = { "Cache-Control": "no-store" };

export const POST = handleRoute(async (request) => {
  const { user } = await requireRole("manager");
  assertSameOrigin(request);
  const body: unknown = await request.json().catch(() => null);

  const supplier = await createSupplier(
    user,
    parseInput(newSupplierSchema, body),
  );
  return Response.json(supplier, { status: 201, headers: NO_STORE });
});

export const PATCH = handleRoute(async (request) => {
  const { user } = await requireRole("manager");
  assertSameOrigin(request);
  const body: unknown = await request.json().catch(() => null);

  const supplier = await updateSupplier(
    user,
    parseInput(supplierChangeSchema, body),
  );
  return Response.json(supplier, { headers: NO_STORE });
});
