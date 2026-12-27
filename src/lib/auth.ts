import "server-only";
import { prismaAdapter } from "better-auth/adapters/prisma";
import { betterAuth } from "better-auth";
import { prisma } from "@/db/client";
import { Role } from "@/db/generated/enums";
import { env } from "./env";
import { logger } from "./logger";
import { PASSWORD_MAX_LENGTH, PASSWORD_MIN_LENGTH } from "./password-policy";

const SEVEN_DAYS_IN_SECONDS = 7 * 24 * 60 * 60;

export const auth = betterAuth({
  appName: "StockDesk",
  baseURL: env.BETTER_AUTH_URL,
  secret: env.BETTER_AUTH_SECRET,
  database: prismaAdapter(prisma, { provider: "postgresql" }),
  emailAndPassword: {
    enabled: true,
    disableSignUp: true,
    minPasswordLength: PASSWORD_MIN_LENGTH,
    maxPasswordLength: PASSWORD_MAX_LENGTH,
  },
  user: {
    additionalFields: {
      role: {
        type: [Role.staff, Role.manager],
        required: true,
        defaultValue: Role.staff,
        input: false,
      },
    },
  },
  session: {
    expiresIn: SEVEN_DAYS_IN_SECONDS,
    // Server Components read the session but cannot renew its cookie.
    disableSessionRefresh: true,
  },
  // Serverless instances do not share memory, so the counters live in the database.
  rateLimit: { enabled: true, storage: "database" },
  advanced: {
    database: { generateId: "uuid" },
    useSecureCookies: env.BETTER_AUTH_URL.startsWith("https://"),
  },
  telemetry: { enabled: false },
  logger: {
    level: "warn",
    log(level, message, ...details) {
      const write = level === "error" ? logger.error : logger.warn;
      write(message, { source: "better-auth", details });
    },
  },
});

export type AuthSession = typeof auth.$Infer.Session;
