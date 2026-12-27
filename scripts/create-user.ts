import { createInterface } from "node:readline/promises";
import { Writable } from "node:stream";
import { parseArgs } from "node:util";
import { prisma } from "@/db/client";
import { createUser, newUserSchema } from "@/lib/create-user";

const USAGE =
  "Usage: bun run user:create --email <email> --name <name> --role <staff|manager>\n" +
  "Set USER_PASSWORD to skip the password prompt.";

async function promptForPassword() {
  if (!process.stdin.isTTY) {
    throw new Error("Set USER_PASSWORD, or run this in a terminal.");
  }

  const silent = new Writable({ write: (_chunk, _encoding, done) => done() });
  const terminal = createInterface({
    input: process.stdin,
    output: silent,
    terminal: true,
  });

  try {
    process.stdout.write("Password: ");
    const password = await terminal.question("");
    process.stdout.write("\nRepeat password: ");
    const repeated = await terminal.question("");
    process.stdout.write("\n");
    if (password !== repeated) throw new Error("The passwords do not match.");
    return password;
  } finally {
    terminal.close();
  }
}

async function main() {
  const { values } = parseArgs({
    options: {
      email: { type: "string" },
      name: { type: "string" },
      role: { type: "string" },
    },
  });

  const details = newUserSchema.omit({ password: true }).safeParse(values);
  if (!details.success) throw new Error(USAGE);

  const password = process.env.USER_PASSWORD || (await promptForPassword());
  const input = newUserSchema.safeParse({ ...details.data, password });
  if (!input.success) {
    throw new Error(input.error.issues.map((issue) => issue.message).join("\n"));
  }

  const user = await createUser(input.data);
  console.log(`Created ${user.role} ${user.email}`);
}

try {
  await main();
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
} finally {
  await prisma.$disconnect();
}
