import { assertSameOrigin } from "@/lib/origin";
import { handleRoute } from "@/lib/route";
import { requireRole } from "@/lib/session";
import { getLatestImport, startImport } from "@/modules/sync/import";
import type { SyncAnswer } from "@/modules/sync/sync-progress";

const NO_STORE = { "Cache-Control": "no-store" };

export const GET = handleRoute(async () => {
  const { user } = await requireRole("manager");

  const answer: SyncAnswer = { run: await getLatestImport(user) };
  return Response.json(answer, { headers: NO_STORE });
});

export const POST = handleRoute(async (request) => {
  const { user } = await requireRole("manager");
  assertSameOrigin(request);

  const { created, run } = await startImport(user);
  const answer: SyncAnswer = { run };
  return Response.json(answer, {
    status: created ? 201 : 200,
    headers: NO_STORE,
  });
});
