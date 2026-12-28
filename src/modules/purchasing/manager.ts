import "server-only";
import type { Role } from "@/db/generated/enums";
import { AppError } from "@/lib/errors";

export interface PurchasingUser {
  id: string;
  role: Role;
}

export function requireManager({ role }: PurchasingUser) {
  if (role !== "manager") {
    throw new AppError(
      403,
      "FORBIDDEN",
      "You do not have permission to do this.",
    );
  }
}
