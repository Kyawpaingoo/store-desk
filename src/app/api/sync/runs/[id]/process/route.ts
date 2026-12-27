import { z } from "zod";
import { parseInput } from "@/lib/errors";
import { assertSameOrigin } from "@/lib/origin";
import { handleRoute } from "@/lib/route";
import { requireRole } from "@/lib/session";
import { processImport } from "@/modules/sync/import";

// The most that Vercel Hobby allows.
export const maxDuration = 300;

const paramsSchema = z.object({ id: z.uuid("This is not an import ID.") });

export const POST = handleRoute(
  async (request, { params }: RouteContext<"/api/sync/runs/[id]/process">) => {
    const { user } = await requireRole("manager");
    assertSameOrigin(request);
    const { id } = parseInput(paramsSchema, await params);

    return Response.json(await processImport(user, id), {
      headers: { "Cache-Control": "no-store" },
    });
  },
);
