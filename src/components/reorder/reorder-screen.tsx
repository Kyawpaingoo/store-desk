"use client";

import Link from "next/link";
import { useMemo, useRef, useState } from "react";
import { Message } from "@/components/message";
import { Button } from "@/components/ui/button";
import type { NewPurchaseOrdersAnswer } from "@/modules/purchasing/purchase-order";
import type { ReorderPage } from "@/modules/purchasing/reorder-row";
import { countText } from "./count-text";
import { CreateOrdersButton, planText } from "./create-orders-button";
import { ReorderFilters } from "./reorder-filters";
import { ReorderGrid } from "./reorder-grid";
import {
  arrangeRows,
  listSuppliers,
  needsSetup,
  planOrders,
  toListRow,
  type ReorderView,
} from "./reorder-list";
import { SalesNotice } from "./sales-notice";
import { salesSource } from "./sales-text";

const FIRST_VIEW: ReorderView = {
  search: "",
  show: "all",
  supplierId: "",
  sort: "sku",
  direction: "asc",
};

interface ReorderScreenProps extends ReorderPage {
  isManager: boolean;
}

export function ReorderScreen({ rows, sales, isManager }: ReorderScreenProps) {
  const createdRef = useRef<HTMLElement>(null);
  const listRef = useRef<HTMLElement>(null);
  const [view, setView] = useState(FIRST_VIEW);
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const [typed, setTyped] = useState<ReadonlyMap<string, string>>(new Map());
  const [created, setCreated] = useState<NewPurchaseOrdersAnswer["orders"]>([]);

  const isSalesKnown = sales.lastSuccess !== null;
  const list = useMemo(
    () => rows.map((row) => toListRow(row, isSalesKnown)),
    [rows, isSalesKnown],
  );
  const shown = useMemo(() => arrangeRows(list, view), [list, view]);
  const plan = planOrders(list, selected, typed);
  const setupCount = list.filter(needsSetup).length;
  const suggested = shown.filter((entry) => entry.suggested);

  function changeView(change: Partial<ReorderView>) {
    setView((current) => ({ ...current, ...change }));
    setPage(1);
  }

  function select(ids: string[], isSelected: boolean) {
    setSelected((current) => {
      const next = new Set(current);
      for (const id of ids) {
        if (isSelected) next.add(id);
        else next.delete(id);
      }
      return next;
    });
  }

  function finish(orders: NewPurchaseOrdersAnswer["orders"]) {
    const ordered = new Set(plan.lines.map(({ variantId }) => variantId));
    setCreated(orders);
    setSelected(new Set());
    setTyped((current) => new Map([...current].filter(([id]) => !ordered.has(id))));
  }

  if (rows.length === 0) {
    return (
      <Message
        title="Nothing to reorder yet"
        text="Items appear here after the first import from Shopify."
      />
    );
  }

  return (
    <>
      <SalesNotice sales={sales} />
      {created.length > 0 && (
        <CreatedOrders
          ref={createdRef}
          orders={created}
          onDismiss={() => {
            listRef.current?.focus();
            setCreated([]);
          }}
        />
      )}
      <ReorderFilters
        view={view}
        suppliers={listSuppliers(list)}
        onChange={changeView}
      />
      <section
        ref={listRef}
        aria-label="Items to reorder"
        tabIndex={-1}
        className="flex min-h-80 flex-col gap-3 outline-offset-4 outline-foreground focus-visible:outline-2"
      >
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
          <CreateOrdersButton
            plan={plan}
            onCreated={finish}
            onFocusCreated={() => createdRef.current?.focus()}
          />
          <p role="status" className="tabular-nums">
            {planText(plan)}
          </p>
          <div className="flex gap-2 sm:ml-auto">
            {selected.size > 0 && (
              <Button variant="ghost" onClick={() => setSelected(new Set())}>
                Clear selection
              </Button>
            )}
            {suggested.length > 0 && (
              <Button
                variant="outline"
                onClick={() =>
                  select(
                    suggested.map(({ id }) => id),
                    true,
                  )
                }
              >
                Select {countText(suggested.length, "suggestion")}
              </Button>
            )}
          </div>
        </div>
        {setupCount > 0 && (
          <p className="text-sm text-muted-foreground tabular-nums">
            {countText(setupCount, "item")} cannot be ordered yet, because setup
            is needed.{" "}
            {isManager
              ? "The link in the row opens the page where you can add what is missing."
              : "Ask a manager to add what is missing."}
          </p>
        )}
        {shown.length === 0 ? (
          <Message
            title="No items match these filters"
            text="Change the search, or show all items."
          />
        ) : (
          <ReorderGrid
            rows={shown}
            view={view}
            page={page}
            selected={selected}
            typed={typed}
            salesSource={salesSource(sales)}
            onPageChange={setPage}
            onSortChange={changeView}
            onSelect={(id, isSelected) => select([id], isSelected)}
            onType={(id, text) =>
              setTyped((current) => new Map(current).set(id, text))
            }
          />
        )}
      </section>
    </>
  );
}

interface CreatedOrdersProps {
  ref: React.Ref<HTMLElement>;
  orders: NewPurchaseOrdersAnswer["orders"];
  onDismiss: () => void;
}

function CreatedOrders({ ref, orders, onDismiss }: CreatedOrdersProps) {
  return (
    <section
      ref={ref}
      aria-label="Created orders"
      tabIndex={-1}
      className="flex flex-col items-start gap-3 rounded-lg border p-4 text-sm outline-foreground focus-visible:outline-2"
    >
      <h2 className="font-medium">{countText(orders.length, "draft")} created</h2>
      <ul className="flex flex-col gap-1">
        {orders.map(({ id, number, supplierName }) => (
          <li key={id}>
            <Link href={`/orders/${id}`} className="underline underline-offset-4">
              {number}
            </Link>{" "}
            <span className="text-muted-foreground">{supplierName}</span>
          </li>
        ))}
      </ul>
      <Button variant="outline" size="sm" onClick={onDismiss}>
        Dismiss
      </Button>
    </section>
  );
}
