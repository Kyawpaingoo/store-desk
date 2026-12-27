"use client";

import {
  createContext,
  Suspense,
  use,
  useReducer,
  type Dispatch,
  type ReactNode,
} from "react";
import { useStockCheck } from "@/hooks/use-stock-check";
import { useUnsavedWarning } from "@/hooks/use-unsaved-warning";
import {
  NO_EDITS,
  stockEditsReducer,
  type StockEditsAction,
  type StockEditsState,
} from "./stock-edits";

const StateContext = createContext<StockEditsState>(NO_EDITS);
const DispatchContext = createContext<Dispatch<StockEditsAction>>(() => {});

/** Lives in the layout, so the edits stay while the user moves between pages. */
export function StockEditsProvider({ children }: { children: ReactNode }) {
  const [state, dispatch] = useReducer(stockEditsReducer, NO_EDITS);
  useUnsavedWarning(state.edits.size > 0);

  return (
    <StateContext value={state}>
      <DispatchContext value={dispatch}>
        {children}
        {/* React Query reads the clock, which Next.js does not allow in the prerendered part. */}
        <Suspense fallback={null}>
          <StockChecker />
        </Suspense>
      </DispatchContext>
    </StateContext>
  );
}

function StockChecker() {
  useStockCheck(useStockEdits().edits, useStockEditsDispatch());
  return null;
}

export const useStockEdits = () => use(StateContext);
export const useStockEditsDispatch = () => use(DispatchContext);
