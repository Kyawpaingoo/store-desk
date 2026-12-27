import { z } from "zod";
import { parseInput } from "@/lib/errors";
import { assertSameOrigin } from "@/lib/origin";
import { handleRoute } from "@/lib/route";
import { requireSession } from "@/lib/session";
import { processBatch } from "@/modules/stock-batches/batch-process";

// The most that Vercel Hobby allows.
export const maxDuration = 300;

const paramsSchema = z.object({ id: z.uuid("This is not a save ID.") });

export const POST = handleRoute(
  async (request, { params }: RouteContext<"/api/stock-batches/[id]/process">) => {
    const { user } = await requireSession();
    assertSameOrigin(request);
    const { id } = parseInput(paramsSchema, await params);

    return Response.json(await processBatch(user, id), {
      headers: { "Cache-Control": "no-store" },
    });
  },
);
