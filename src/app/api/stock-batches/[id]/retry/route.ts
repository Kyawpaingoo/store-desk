import { z } from "zod";
import { parseInput } from "@/lib/errors";
import { assertSameOrigin } from "@/lib/origin";
import { handleRoute } from "@/lib/route";
import { requireSession } from "@/lib/session";
import { retryBatch } from "@/modules/stock-batches/batch-process";

const paramsSchema = z.object({ id: z.uuid("This is not a save ID.") });

export const POST = handleRoute(
  async (request, { params }: RouteContext<"/api/stock-batches/[id]/retry">) => {
    const { user } = await requireSession();
    assertSameOrigin(request);
    const { id } = parseInput(paramsSchema, await params);

    return Response.json(await retryBatch(user, id), {
      headers: { "Cache-Control": "no-store" },
    });
  },
);
