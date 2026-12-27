import "server-only";
import { hashPassword } from "better-auth/crypto";
import { z } from "zod";
import { prisma } from "@/db/client";
import { Prisma } from "@/db/generated/client";
import { Role } from "@/db/generated/enums";
import { PASSWORD_MAX_LENGTH, PASSWORD_MIN_LENGTH } from "./password-policy";

export const newUserSchema = z.object({
  email: z.email().toLowerCase(),
  name: z.string().trim().min(1),
  role: z.enum(Role),
  password: z.string().min(PASSWORD_MIN_LENGTH).max(PASSWORD_MAX_LENGTH),
});

export async function createUser(input: z.input<typeof newUserSchema>) {
  const { password, ...user } = newUserSchema.parse(input);
  const id = crypto.randomUUID();
  const passwordHash = await hashPassword(password);

  try {
    return await prisma.user.create({
      data: {
        ...user,
        id,
        accounts: {
          create: {
            accountId: id,
            providerId: "credential",
            password: passwordHash,
          },
        },
      },
      select: { id: true, email: true, role: true },
    });
  } catch (error) {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2002"
    ) {
      throw new Error(`A user with the email ${user.email} already exists.`, {
        cause: error,
      });
    }
    throw error;
  }
}
