import { assertCronSecret } from "@/lib/cron";
import { handleRoute } from "@/lib/route";
import { runDailySales } from "@/modules/sync/daily-sales";

// The most that Vercel Hobby allows.
export const maxDuration = 300;

export const POST = handleRoute(async (request) => {
  assertCronSecret(request);

  return Response.json(await runDailySales(), {
    headers: { "Cache-Control": "no-store" },
  });
});
