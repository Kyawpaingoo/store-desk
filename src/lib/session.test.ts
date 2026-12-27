import { beforeEach, expect, test, vi } from "vitest";
import { requirePageSession, requireRole, requireSession } from "./session";

const getSession = vi.hoisted(() => vi.fn());

vi.mock("./auth", () => ({ auth: { api: { getSession } } }));
vi.mock("next/headers", () => ({
  headers: () => Promise.resolve(new Headers()),
}));
vi.mock("next/navigation", () => ({
  redirect: (path: string) => {
    throw new Error(`redirect ${path}`);
  },
}));

beforeEach(() => {
  getSession.mockReset();
});

test("no session gives 401", async () => {
  getSession.mockResolvedValue(null);

  await expect(requireSession()).rejects.toMatchObject({ status: 401 });
  await expect(requireRole("manager")).rejects.toMatchObject({ status: 401 });
});

test("pages send a signed-out visitor to sign-in", async () => {
  getSession.mockResolvedValue(null);

  await expect(requirePageSession()).rejects.toThrow("redirect /sign-in");
});

test("staff cannot pass the manager check", async () => {
  getSession.mockResolvedValue({ user: { role: "staff" } });

  await expect(requireRole("manager")).rejects.toMatchObject({ status: 403 });
});

test("a manager passes the manager check", async () => {
  const session = { user: { role: "manager" } };
  getSession.mockResolvedValue(session);

  await expect(requireRole("manager")).resolves.toBe(session);
});
