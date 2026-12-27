import { describe, expect, test } from "vitest";
import { gridDatabaseUrl } from "./target";

describe("gridDatabaseUrl", () => {
  test.each(["localhost:5432", "127.0.0.1:5432", "[::1]:5432"])(
    "points a local URL at the grid database: %s",
    (host) => {
      expect(
        gridDatabaseUrl({ DIRECT_URL: `postgresql://user:pw@${host}/main` }),
      ).toBe(`postgresql://user:pw@${host}/storedesk_grid`);
    },
  );

  test.each([
    "postgresql://user:pw@db.example.com/main",
    "postgresql://user:pw@localhost.example.com/main",
    "postgresql://user:pw@localhost/main?host=db.example.com",
    "postgresql://user:pw@localhost/main?hostaddr=203.0.113.5",
    "postgresql:///main",
  ])("refuses a host that is not local: %s", (url) => {
    for (const DEMO_MODE of [undefined, "", "false", "1"]) {
      expect(() => gridDatabaseUrl({ DIRECT_URL: url, DEMO_MODE })).toThrow(
        "only when DEMO_MODE=true",
      );
    }
  });

  test.each([
    "prisma+postgres://localhost:51213/?api_key=x",
    "http://localhost:5432/main",
    "mysql://localhost:5432/main",
  ])("refuses another protocol, even in demo mode: %s", (url) => {
    expect(() =>
      gridDatabaseUrl({ DIRECT_URL: url, DEMO_MODE: "true" }),
    ).toThrow("must be a PostgreSQL URL");
  });

  test("accepts a remote host in demo mode", () => {
    expect(
      gridDatabaseUrl({
        DIRECT_URL: "postgresql://user:pw@db.example.com/main",
        DEMO_MODE: "true",
      }),
    ).toBe("postgresql://user:pw@db.example.com/storedesk_grid");
  });

  test.each([undefined, "", "not a url"])("refuses DIRECT_URL %j", (url) => {
    expect(() => gridDatabaseUrl({ DIRECT_URL: url })).toThrow("DIRECT_URL");
  });
});
