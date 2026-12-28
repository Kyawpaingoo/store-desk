import { CheckIcon } from "lucide-react";
import { formatAmount, formatCount } from "@/components/format";
import { Message } from "@/components/message";
import { Badge } from "@/components/ui/badge";
import type {
  SupplierDetails,
  SupplierItemView,
} from "@/modules/purchasing/supplier";
import { AddItemButton, EditItemButton } from "./item-form-dialog";
import { NotSet } from "./not-set";
import { RemoveItemButton } from "./remove-item-button";
import { ReorderSettingButton } from "./reorder-setting-button";
import { formatDays } from "./supplier-text";
import { variantTitle } from "./variant-text";

const HEADING_ID = "supplier-items";
const CELL = "px-3 py-2";
const NUMBER = "text-right tabular-nums whitespace-nowrap";
const GROUP_START = "border-l";
const FIRST_COLUMN = "sticky left-0 z-10 min-w-36 bg-background max-sm:max-w-36";

interface SupplierItemsProps {
  supplier: SupplierDetails;
  isManager: boolean;
}

export function SupplierItems({ supplier, isManager }: SupplierItemsProps) {
  const { items, id, name, currency } = supplier;
  const withoutCarton = items.filter(({ cartonSize }) => cartonSize === null);

  return (
    <section
      aria-labelledby={HEADING_ID}
      className="flex flex-col gap-3 text-sm"
    >
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <h2 id={HEADING_ID} tabIndex={-1} className="font-medium">
          Items{" "}
          <span className="font-normal text-muted-foreground tabular-nums">
            ({formatCount(items.length)})
          </span>
        </h2>
        {isManager && (
          <div className="ml-auto">
            <AddItemButton
              supplier={{
                id,
                name,
                currency,
                variantIds: items.map(({ variant }) => variant.id),
              }}
            />
          </div>
        )}
      </div>
      {withoutCarton.length > 0 && (
        <p>
          {withoutCarton.length === 1
            ? "1 item has"
            : `${formatCount(withoutCarton.length)} items have`}{" "}
          no carton size. The reorder page needs it to suggest a quantity.
        </p>
      )}
      {items.length === 0 ? (
        <Message
          title="No items yet"
          text={
            isManager
              ? "Add the products that this supplier sells to you, with their unit cost."
              : "Items appear here after a manager adds them."
          }
        />
      ) : (
        <>
          <p className="text-muted-foreground">
            Safety stock and cover days belong to the item itself, so they are
            the same with every supplier. The other values are for {name} only.
          </p>
          <ItemTable supplier={supplier} isManager={isManager} />
        </>
      )}
    </section>
  );
}

function ItemTable({ supplier, isManager }: SupplierItemsProps) {
  return (
    // Without `relative`, the sr-only headings would widen the whole page on a phone.
    <div className="relative shrink-0 overflow-x-auto rounded-lg border">
      <table
        aria-labelledby={HEADING_ID}
        className="w-full border-separate border-spacing-0 text-left"
      >
        <thead className="bg-muted text-muted-foreground">
          <tr className="*:px-3 *:pt-2 *:text-xs *:font-normal">
            <td className="sticky left-0 z-10 bg-muted" />
            <th scope="colgroup" colSpan={isManager ? 5 : 4}>
              With this supplier
            </th>
            <th
              scope="colgroup"
              colSpan={isManager ? 3 : 2}
              className={GROUP_START}
            >
              With every supplier
            </th>
          </tr>
          <tr className="*:border-b *:px-3 *:py-2 *:font-medium *:whitespace-nowrap">
            <th scope="col" className="sticky left-0 z-10 bg-muted">
              Item
            </th>
            <th scope="col" className="text-right">
              Unit cost
            </th>
            <th scope="col" className="text-right">
              Carton size
            </th>
            <th scope="col" className="text-right">
              Minimum order
            </th>
            <th scope="col">Preferred</th>
            {isManager && (
              <th scope="col">
                <span className="sr-only">Change item</span>
              </th>
            )}
            <th scope="col" className={`${GROUP_START} text-right`}>
              Safety stock
            </th>
            <th scope="col" className="text-right">
              Cover days
            </th>
            {isManager && (
              <th scope="col">
                <span className="sr-only">Change reorder settings</span>
              </th>
            )}
          </tr>
        </thead>
        <tbody className="[&>tr:last-child>*]:border-b-0">
          {supplier.items.map((item) => (
            <ItemRow
              key={item.id}
              item={item}
              supplier={supplier}
              isManager={isManager}
            />
          ))}
        </tbody>
      </table>
    </div>
  );
}

interface ItemRowProps extends SupplierItemsProps {
  item: SupplierItemView;
}

function ItemRow({ item, supplier, isManager }: ItemRowProps) {
  const { variant, unitCost, cartonSize, minimumOrder, preferred } = item;
  const { currency, name } = supplier;

  return (
    <tr className="*:border-b *:align-top">
      <th
        scope="row"
        className={`${CELL} ${FIRST_COLUMN} text-left font-normal`}
      >
        <span className="font-medium wrap-anywhere">
          {variant.sku || "No SKU"}
        </span>
        <span className="block text-muted-foreground">
          {variantTitle(variant)}
        </span>
      </th>
      <td className={`${CELL} ${NUMBER}`}>
        {currency} {formatAmount(unitCost)}
      </td>
      <td className={`${CELL} ${NUMBER}`}>
        {cartonSize === null ? <NotSet /> : formatCount(cartonSize)}
      </td>
      <td className={`${CELL} ${NUMBER}`}>{formatCount(minimumOrder)}</td>
      <td className={CELL}>
        {preferred ? (
          <Badge variant="outline">
            <CheckIcon aria-hidden="true" />
            Preferred
          </Badge>
        ) : (
          <span className="text-muted-foreground">No</span>
        )}
      </td>
      {isManager && (
        <td className="px-1 py-1 whitespace-nowrap">
          <EditItemButton item={item} currency={currency} />
          <RemoveItemButton
            item={{ id: item.id, variant }}
            supplierName={name}
            focusAfterId={HEADING_ID}
          />
        </td>
      )}
      <td className={`${CELL} ${NUMBER} ${GROUP_START}`}>
        {formatCount(item.safetyStock)}
      </td>
      <td className={`${CELL} ${NUMBER}`}>{formatDays(item.coverDays)}</td>
      {isManager && (
        <td className="px-1 py-1">
          <ReorderSettingButton
            variant={variant}
            safetyStock={item.safetyStock}
            coverDays={item.coverDays}
          />
        </td>
      )}
    </tr>
  );
}
