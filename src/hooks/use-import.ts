"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { requestJson } from "@/components/request";
import {
  canRetry,
  hasNewlyEnded,
  isRunning,
  newestRun,
  nextCallDelay,
  pollDelay,
  resultAfterFailure,
  type ProcessResult,
} from "@/components/sync/import-run";
import type {
  ProcessAnswer,
  SyncAnswer,
  SyncProgress,
} from "@/modules/sync/sync-progress";

const LATEST_KEY = ["import", "latest"];
const START_KEY = ["import", "start"];
const processKey = (runId: string | undefined) => ["import", "process", runId];

/** Reads the latest import and, while one is running, asks the server for the next piece of work. */
export function useImport() {
  const client = useQueryClient();
  const router = useRouter();

  const readKnown = () => client.getQueryData<SyncProgress | null>(LATEST_KEY);

  function keepNewest(incoming: SyncProgress | null, isOvertaken = false) {
    const known = readKnown();
    const run = newestRun(known ?? null, incoming, isOvertaken);
    if (known !== undefined && hasNewlyEnded(known, run)) dropOldStock();
    return run;
  }

  function saveAnswer(incoming: SyncProgress | null) {
    client.setQueryData<SyncProgress | null>(LATEST_KEY, keepNewest(incoming));
  }

  function dropOldStock() {
    client.removeQueries({ queryKey: ["stock"], type: "inactive" });
    // The user may have gone to the grid while the last call was still running.
    void client.invalidateQueries({ queryKey: ["stock"] });
    // The router keeps visited pages for the Back button.
    router.refresh();
  }

  const latest = useQuery({
    queryKey: LATEST_KEY,
    queryFn: async ({ signal }) => {
      const sentAt = Date.now();
      const { run } = await requestJson<SyncAnswer>("/api/sync/import", {
        signal,
      });
      const answeredAt = client.getQueryState(LATEST_KEY)?.dataUpdatedAt ?? 0;
      return keepNewest(run, answeredAt >= sentAt);
    },
    // Kept so that a call still running after the user leaves Settings can tell what is new.
    gcTime: Infinity,
    // The default waits silently while the browser is offline, with no error to show.
    networkMode: "always",
    retry: (failures, error) => failures < 2 && canRetry(error),
    refetchInterval: ({ state }) => {
      const process = client.getQueryState(processKey(state.data?.id));
      const hasStopped =
        isRefused(state.error) ||
        (process?.status === "error" && process.fetchStatus === "idle");
      return pollDelay(state.data, hasStopped);
    },
  });
  const run = latest.data;

  const process = useQuery({
    queryKey: processKey(run?.id),
    // Without the abort signal, a call outlives this component. Mounting again then joins that
    // call instead of sending a second one.
    queryFn: async (): Promise<ProcessResult> => {
      let answer: ProcessAnswer;
      try {
        answer = await requestJson<ProcessAnswer>(
          `/api/sync/runs/${run?.id}/process`,
          { method: "POST" },
        );
      } catch (error) {
        if (error instanceof Error && canRetry(error)) {
          return resultAfterFailure(readKnown() ?? null);
        }
        throw error;
      }
      saveAnswer(answer.run);
      return { waitSeconds: answer.nextRequestInSeconds, failedAt: null };
    },
    enabled: isRunning(run) && !isRefused(latest.error),
    networkMode: "always",
    retry: false,
    refetchInterval: ({ state }) => nextCallDelay(state),
    refetchIntervalInBackground: true,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });

  // The variable is the run that was shown at the click. The error is about a later one.
  const start = useMutation<SyncAnswer, Error, string | null>({
    mutationKey: START_KEY,
    mutationFn: () => requestJson("/api/sync/import", { method: "POST" }),
    networkMode: "always",
    onSuccess: ({ run: started }) => saveAnswer(started),
    // The import may have started even though the answer was lost.
    onError: () => client.invalidateQueries({ queryKey: LATEST_KEY }),
  });

  function startImport() {
    // A second click can arrive before React has rendered the first one.
    const known = readKnown();
    if (isRunning(known) || client.isMutating({ mutationKey: START_KEY })) return;
    start.mutate(known?.id ?? null);
  }

  return { latest, process, start, startImport };
}

function isRefused(error: Error | null) {
  return error !== null && !canRetry(error);
}
