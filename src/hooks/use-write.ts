"use client";

import { useMutation } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { useRef } from "react";
import { requestJson } from "@/components/request";

export interface WriteRequest {
  url: string;
  method: "POST" | "PATCH" | "DELETE";
}

interface WriteCallbacks<Answer> {
  /** Not called when the component is gone by then. */
  onSuccess?: (answer: Answer) => void;
  onError?: (error: Error) => void;
}

/** Sends one change at a time, then loads the data of the page again. */
export function useWrite<Answer>({ url, method }: WriteRequest) {
  const router = useRouter();
  const isSending = useRef(false);

  const { mutate, reset, isPending, error } = useMutation<
    Answer,
    Error,
    unknown
  >({
    mutationFn: (body) =>
      requestJson(url, {
        method,
        ...(body !== undefined && {
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        }),
      }),
    networkMode: "always",
    onSuccess: () => router.refresh(),
    onSettled: () => {
      isSending.current = false;
    },
  });

  function send(body: unknown, callbacks: WriteCallbacks<Answer> = {}) {
    // A second click can arrive before React has rendered the first one.
    if (isSending.current) return;
    isSending.current = true;
    mutate(body, callbacks);
  }

  function clearError() {
    if (!isSending.current) reset();
  }

  return { send, clearError, isPending, error };
}
