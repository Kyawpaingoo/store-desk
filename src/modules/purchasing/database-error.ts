import "server-only";
import { Prisma } from "@/db/generated/client";

const CODES = {
  uniqueConflict: "P2002",
  missingReference: "P2003",
  notFound: "P2025",
};

export function isDatabaseError(error: unknown, kind: keyof typeof CODES) {
  return (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    error.code === CODES[kind]
  );
}
