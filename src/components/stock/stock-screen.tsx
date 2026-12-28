"use client";

import { useSearchParams } from "next/navigation";
import { Message } from "@/components/message";
import type { StockLocation } from "@/modules/stock/stock-query";
import { EditedStockList } from "./edited-stock-list";
import { LOCATION_NOT_FOUND } from "./stock-error";
import { StockFilters } from "./stock-filters";
import { NoStockYet, StockList } from "./stock-list-section";
import {
  readEditedOnly,
  readPage,
  readStockView,
  stockPageParams,
  type StockView,
} from "./stock-view";

interface Address {
  view: StockView;
  editedOnly: boolean;
  page: number;
}

export function StockScreen({ locations }: { locations: StockLocation[] }) {
  const { view, editedOnly, page } = readAddress(useSearchParams());

  function readAddress(params: Pick<URLSearchParams, "get">): Address {
    const read = (name: string) => params.get(name);
    return {
      view: readStockView(read, locations),
      editedOnly: readEditedOnly(read),
      page: readPage(read),
    };
  }

  function changeAddress(
    change: (address: Address) => Address,
    history: "push" | "replace",
  ) {
    // The address is current even when React has not rendered the last change yet.
    const current = readAddress(new URLSearchParams(window.location.search));
    const next = change(current);
    const params = addressParams(next);
    if (params === addressParams(current)) return;

    if (history === "push") window.history.pushState(null, "", `?${params}`);
    else window.history.replaceState(null, "", `?${params}`);
  }

  function addressParams(address: Address) {
    return stockPageParams(
      address.view,
      address.editedOnly,
      address.page,
    ).toString();
  }

  /** Another list starts at its first page. */
  function changeView(change: Partial<StockView>, history: "push" | "replace") {
    changeAddress(
      (address) => {
        const view = { ...address.view, ...change };
        const isSame =
          stockPageParams(view, false).toString() ===
          stockPageParams(address.view, false).toString();
        return isSame ? address : { ...address, view, page: 1 };
      },
      history,
    );
  }

  if (locations.length === 0) return <NoStockYet />;

  const List = editedOnly ? EditedStockList : StockList;
  return (
    <>
      <StockFilters
        view={view}
        locations={locations}
        editedOnly={editedOnly}
        onLocationChange={(location) => changeView({ location }, "push")}
        onFilterChange={(change) => changeView(change, "replace")}
        onEditedOnlyChange={(isChecked) =>
          changeAddress(
            (address) => ({ ...address, editedOnly: isChecked, page: 1 }),
            "replace",
          )
        }
      />
      {locations.some(({ id }) => id === view.location) ? (
        <List
          view={view}
          page={page}
          onPageChange={(next) =>
            changeAddress((address) => ({ ...address, page: next }), "push")
          }
          onSortChange={(sort) => changeView(sort, "push")}
        />
      ) : (
        <Message
          title={LOCATION_NOT_FOUND.title}
          text={LOCATION_NOT_FOUND.text}
          isError
        />
      )}
    </>
  );
}
