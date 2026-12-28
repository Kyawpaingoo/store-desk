import { z } from "zod";
import { assertCronSecret } from "@/lib/cron";
import { parseInput } from "@/lib/errors";
import { handleRoute } from "@/lib/route";
import { runDailyCorrection } from "@/modules/sync/daily-correction";

// The most that Vercel Hobby allows.
export const maxDuration = 300;

const querySchema = z.object({
  run: z.uuid("This is not an import ID.").optional(),
});

export const POST = handleRoute(async (request) => {
  assertCronSecret(request);
  const { searchParams } = new URL(request.url);
  const { run } = parseInput(querySchema, Object.fromEntries(searchParams));

  return Response.json(await runDailyCorrection(run), {
    headers: { "Cache-Control": "no-store" },
  });
});
