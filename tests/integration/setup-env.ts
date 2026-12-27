import { inject } from "vitest";
import { testEnv } from "../support/test-env";

Object.assign(
  process.env,
  testEnv(inject("databaseUrl"), "http://localhost:3000"),
);
