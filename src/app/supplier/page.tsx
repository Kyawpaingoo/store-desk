import type { Metadata } from "next";
import { QueryProvider } from "@/components/query-provider";
import { SupplierScreen } from "@/components/supplier-order/supplier-screen";

export const metadata: Metadata = {
  title: { absolute: "Purchase order" },
  description: "Read a purchase order and answer it.",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

export default function SupplierPage() {
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-4 p-4 sm:py-8">
      <QueryProvider>
        <SupplierScreen />
      </QueryProvider>
    </main>
  );
}
