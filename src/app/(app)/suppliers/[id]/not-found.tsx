import Link from "next/link";
import { Message } from "@/components/message";
import { Button } from "@/components/ui/button";

export default function SupplierNotFound() {
  return (
    <main className="p-4">
      <Message
        title="This supplier does not exist"
        text="The address may be wrong. Open the supplier from the list instead."
      >
        <Button asChild variant="outline">
          <Link href="/suppliers">All suppliers</Link>
        </Button>
      </Message>
    </main>
  );
}
