import { TriangleAlertIcon } from "lucide-react";
import { Badge } from "@/components/ui/badge";

export function NotSet() {
  return (
    <Badge variant="outline" className="border-dashed">
      <TriangleAlertIcon aria-hidden="true" />
      Not set
    </Badge>
  );
}
