import { useId } from "react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  NativeSelect,
  NativeSelectOption,
} from "@/components/ui/native-select";
import { REORDER_SHOWS, type ReorderView } from "./reorder-list";

const SHOW_TEXT: Record<ReorderView["show"], string> = {
  all: "All items",
  suggested: "With a suggestion",
  setup: "Setup needed",
};

interface ReorderFiltersProps {
  view: ReorderView;
  suppliers: { id: string; name: string }[];
  onChange: (change: Partial<ReorderView>) => void;
}

export function ReorderFilters({
  view,
  suppliers,
  onChange,
}: ReorderFiltersProps) {
  const id = useId();

  return (
    <div role="search" className="flex flex-wrap items-end gap-x-4 gap-y-3">
      <div className="flex flex-col gap-1.5">
        <Label htmlFor={`${id}-search`}>Search</Label>
        <Input
          id={`${id}-search`}
          type="search"
          className="w-64"
          placeholder="SKU or product"
          autoComplete="off"
          value={view.search}
          onChange={(event) => onChange({ search: event.target.value })}
        />
      </div>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor={`${id}-show`}>Show</Label>
        <NativeSelect
          id={`${id}-show`}
          className="w-44"
          value={view.show}
          onChange={(event) =>
            onChange({ show: event.target.value as ReorderView["show"] })
          }
        >
          {REORDER_SHOWS.map((show) => (
            <NativeSelectOption key={show} value={show}>
              {SHOW_TEXT[show]}
            </NativeSelectOption>
          ))}
        </NativeSelect>
      </div>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor={`${id}-supplier`}>Supplier</Label>
        <NativeSelect
          id={`${id}-supplier`}
          className="w-52"
          value={view.supplierId}
          onChange={(event) => onChange({ supplierId: event.target.value })}
        >
          <NativeSelectOption value="">Every supplier</NativeSelectOption>
          {suppliers.map((supplier) => (
            <NativeSelectOption key={supplier.id} value={supplier.id}>
              {supplier.name}
            </NativeSelectOption>
          ))}
        </NativeSelect>
      </div>
    </div>
  );
}
