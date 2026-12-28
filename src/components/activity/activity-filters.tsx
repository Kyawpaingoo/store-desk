import Form from "next/form";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  NativeSelect,
  NativeSelectOption,
} from "@/components/ui/native-select";
import { ACTIVITY_TYPES, type ActivityQuery } from "@/modules/activity/activity";
import { TYPE_TEXT } from "./activity-text";

interface ActivityFiltersProps {
  query: ActivityQuery;
  people: { id: string; name: string }[];
}

export function ActivityFilters({ query, people }: ActivityFiltersProps) {
  const { by = "", type = "", sku } = query;

  return (
    <Form
      // The fields keep their own values, so another address needs new fields.
      key={JSON.stringify([by, type, sku])}
      action="/activity"
      role="search"
      className="flex flex-wrap items-end gap-x-4 gap-y-3"
    >
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="activity-by">Who</Label>
        <NativeSelect
          id="activity-by"
          name="by"
          className="w-48"
          defaultValue={by}
        >
          <NativeSelectOption value="">Everyone</NativeSelectOption>
          <NativeSelectOption value="shopify">Shopify</NativeSelectOption>
          <NativeSelectOption value="system">Scheduled job</NativeSelectOption>
          <NativeSelectOption value="supplier">Supplier</NativeSelectOption>
          {people.map(({ id, name }) => (
            <NativeSelectOption key={id} value={id}>
              {name}
            </NativeSelectOption>
          ))}
        </NativeSelect>
      </div>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="activity-type">What</Label>
        <NativeSelect
          id="activity-type"
          name="type"
          className="w-52"
          defaultValue={type}
        >
          <NativeSelectOption value="">Everything</NativeSelectOption>
          {ACTIVITY_TYPES.map((value) => (
            <NativeSelectOption key={value} value={value}>
              {TYPE_TEXT[value]}
            </NativeSelectOption>
          ))}
        </NativeSelect>
      </div>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="activity-sku">SKU</Label>
        <Input
          id="activity-sku"
          name="sku"
          type="search"
          className="w-48"
          autoComplete="off"
          maxLength={100}
          defaultValue={sku}
        />
      </div>
      <Button type="submit">Filter</Button>
      {(by || type || sku) && (
        <Button asChild variant="ghost">
          <Link href="/activity">Clear filters</Link>
        </Button>
      )}
    </Form>
  );
}
