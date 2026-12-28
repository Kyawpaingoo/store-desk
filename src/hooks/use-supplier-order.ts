"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { requestJson } from "@/components/request";
import type {
  SupplierOrderView,
  SupplierReplyBody,
} from "@/modules/purchasing/supplier-order";

// The token travels in the body only, because addresses end up in logs.
function post(url: string, body: { token: string }) {
  return requestJson<SupplierOrderView>(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

/** Reads the order of a link without changing it, and sends the reply of the supplier. */
export function useSupplierOrder(token: string) {
  const client = useQueryClient();
  const queryKey = ["supplier-order", token];

  const order = useQuery({
    queryKey,
    queryFn: () => post("/api/supplier/order", { token }),
    enabled: token !== "",
    staleTime: Infinity,
    networkMode: "always",
    retry: false,
  });

  const reply = useMutation<SupplierOrderView, Error, SupplierReplyBody>({
    mutationFn: (body) => post("/api/supplier/respond", body),
    networkMode: "always",
    onSuccess: (answer) => client.setQueryData(queryKey, answer),
  });

  return { order, reply };
}
