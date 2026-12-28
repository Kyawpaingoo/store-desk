import Link from "next/link";
import { Message } from "@/components/message";
import { Button } from "@/components/ui/button";

export default function OrderNotFound() {
  return (
    <main className="p-4">
      <Message
        title="This order does not exist"
        text="The address may be wrong. Open the order from the list instead."
      >
        <Button asChild variant="outline">
          <Link href="/orders">All orders</Link>
        </Button>
      </Message>
    </main>
  );
}
