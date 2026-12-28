"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { RequestError, requestJson } from "@/components/request";
import type {
  NotificationList,
  ReadNotifications,
} from "@/modules/activity/notification";

const KEY = ["notifications"];
const CHECK_MS = 30_000;

export function useNotifications() {
  const client = useQueryClient();

  const list = useQuery({
    queryKey: KEY,
    queryFn: ({ signal }) =>
      requestJson<NotificationList>("/api/notifications", { signal }),
    networkMode: "always",
    retry: false,
    // After the session has ended, only coming back to the tab can help.
    refetchInterval: ({ state }) =>
      state.error instanceof RequestError && state.error.status === 401
        ? false
        : CHECK_MS,
  });

  const markRead = useMutation<NotificationList, Error, ReadNotifications>({
    mutationFn: (input) =>
      requestJson("/api/notifications/read", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(input),
      }),
    networkMode: "always",
    onSuccess: async (answer) => {
      // A check that started earlier would bring the old state back.
      await client.cancelQueries({ queryKey: KEY });
      client.setQueryData(KEY, answer);
    },
  });

  return { list, markRead };
}
