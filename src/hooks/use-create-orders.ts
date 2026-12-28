"use client";

import { useRef } from "react";
import type {
  NewPurchaseOrdersAnswer,
  NewPurchaseOrdersBody,
} from "@/modules/purchasing/purchase-order";
import { useWrite } from "./use-write";

type Lines = NewPurchaseOrdersBody["lines"];
type Orders = NewPurchaseOrdersAnswer["orders"];

export function useCreateOrders() {
  const lastRequest = useRef({ content: "", id: "" });
  const { send, clearError, isPending, error } =
    useWrite<NewPurchaseOrdersAnswer>({
      url: "/api/purchase-orders",
      method: "POST",
    });

  function create(lines: Lines, onCreated: (orders: Orders) => void) {
    // The first answer can be lost. The same ID then finds the orders it created.
    const content = JSON.stringify(lines);
    if (lastRequest.current.content !== content) {
      lastRequest.current = { content, id: crypto.randomUUID() };
    }
    send(
      { clientRequestId: lastRequest.current.id, lines },
      {
        onSuccess: ({ orders }) => {
          // Ordering the same again later is a new request.
          lastRequest.current = { content: "", id: "" };
          onCreated(orders);
        },
      },
    );
  }

  return { create, clearError, isPending, error };
}
