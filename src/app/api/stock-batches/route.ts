import { parseInput } from "@/lib/errors";
import { assertSameOrigin } from "@/lib/origin";
import { handleRoute } from "@/lib/route";
import { requireSession } from "@/lib/session";
import { createBatch } from "@/modules/stock-batches/batch-create";
import { newBatchSchema } from "@/modules/stock-batches/new-batch";

export const POST = handleRoute(async (request) => {
  const { user } = await requireSession();
  assertSameOrigin(request);
  const body: unknown = await request.json().catch(() => null);

  const { created, batch } = await createBatch(
    user,
    parseInput(newBatchSchema, body),
  );
  return Response.json(batch, {
    status: created ? 201 : 200,
    headers: { "Cache-Control": "no-store" },
  });
});
