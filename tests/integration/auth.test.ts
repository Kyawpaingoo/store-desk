import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  expect,
  test,
  vi,
} from "vitest";
import * as authRoute from "@/app/api/auth/[...all]/route";
import { prisma } from "@/db/client";
import { auth } from "@/lib/auth";
import { createUser } from "@/lib/create-user";
import { getSession, requireRole, requireSession } from "@/lib/session";

const APP_URL = "http://localhost:3000";
const PASSWORD = "correct horse battery";

const requestHeaders = vi.hoisted(() => ({ current: new Headers() }));
vi.mock("next/headers", () => ({
  headers: () => Promise.resolve(requestHeaders.current),
}));

function authRequest(path: string, body: unknown, headers = {}) {
  return new Request(`${APP_URL}/api/auth/${path}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Origin: APP_URL,
      ...headers,
    },
    body: JSON.stringify(body),
  });
}

function post(path: string, body: unknown, headers = {}) {
  return authRoute.POST(authRequest(path, body, headers), {
    params: Promise.resolve({ all: path.split("/") }),
  });
}

function cookieFrom(response: Response) {
  return response.headers
    .getSetCookie()
    .map((cookie) => cookie.split(";")[0])
    .join("; ");
}

async function signIn(email: string) {
  const response = await post("sign-in/email", { email, password: PASSWORD });
  expect(response.status).toBe(200);
  return cookieFrom(response);
}

beforeAll(async () => {
  await createUser({
    email: "Manager@example.com",
    name: "Mia Manager",
    role: "manager",
    password: PASSWORD,
  });
  await createUser({
    email: "staff@example.com",
    name: "Sam Staff",
    role: "staff",
    password: PASSWORD,
  });
});

beforeEach(async () => {
  requestHeaders.current = new Headers();
  await prisma.rateLimit.deleteMany();
});

afterEach(() => vi.restoreAllMocks());

afterAll(() => prisma.$disconnect());

test("the sign-up route does not exist", async () => {
  const response = await post("sign-up/email", {
    email: "new@example.com",
    name: "New",
    password: PASSWORD,
  });

  expect(response.status).toBe(404);
  expect(await response.json()).toEqual({
    error: {
      code: "NOT_FOUND",
      message: "This address does not exist.",
      fields: {},
    },
  });
});

test("Better Auth refuses sign-up when called directly", async () => {
  const response = await auth.handler(
    authRequest("sign-up/email", {
      email: "new@example.com",
      name: "New",
      password: PASSWORD,
    }),
  );

  expect(response.status).toBe(400);
  expect(await response.json()).toMatchObject({
    code: "EMAIL_PASSWORD_SIGN_UP_DISABLED",
  });
  expect(
    await prisma.user.count({ where: { email: "new@example.com" } }),
  ).toBe(0);
});

test.each([
  ["manager@example.com", "manager"],
  ["staff@example.com", "staff"],
])("%s signs in with the role %s", async (email, role) => {
  requestHeaders.current = new Headers({ cookie: await signIn(email) });

  const session = await requireSession();

  expect(session.user).toMatchObject({ email, role });
});

test("a wrong password is refused", async () => {
  const response = await post("sign-in/email", {
    email: "staff@example.com",
    password: "wrong password here",
  });

  expect(response.status).toBe(401);
  expect(response.headers.getSetCookie()).toEqual([]);
  expect(await response.json()).toEqual({
    error: {
      code: "INVALID_EMAIL_OR_PASSWORD",
      message: "Invalid email or password",
      fields: {},
    },
  });
});

test("a refused sign-in is logged with the request ID", async () => {
  const write = vi.spyOn(console, "warn").mockImplementation(() => undefined);

  await post(
    "sign-in/email",
    { email: "staff@example.com", password: "wrong password here" },
    { "x-request-id": "request-1" },
  );

  expect(write).toHaveBeenCalledOnce();
  expect(JSON.parse(String(write.mock.calls[0][0]))).toMatchObject({
    source: "better-auth",
    requestId: "request-1",
  });
});

test("the fourth sign-in within 10 seconds is refused", async () => {
  const attempt = () =>
    post("sign-in/email", { email: "staff@example.com", password: PASSWORD });

  for (const expected of [200, 200, 200]) {
    expect((await attempt()).status).toBe(expected);
  }
  const refused = await attempt();

  expect(refused.status).toBe(429);
  expect(Number(refused.headers.get("X-Retry-After"))).toBeGreaterThan(0);
  expect(await refused.json()).toMatchObject({
    error: { code: "RATE_LIMITED", fields: {} },
  });
  expect(
    await prisma.rateLimit.findMany({ select: { key: true, count: true } }),
  ).toEqual([{ key: expect.stringContaining("/sign-in/email"), count: 3 }]);
});

test("the sign-in body does not contain the session token", async () => {
  const response = await post("sign-in/email", {
    email: "staff@example.com",
    password: PASSWORD,
  });

  expect(response.headers.getSetCookie().join()).toContain("HttpOnly");
  expect(await response.json()).toEqual({ success: true });
});

test("sign-in from another origin is refused", async () => {
  const response = await post(
    "sign-in/email",
    { email: "staff@example.com", password: PASSWORD },
    { Origin: "https://attacker.example" },
  );

  expect(response.status).toBe(403);
});

test("a user cannot set their own role", async () => {
  const cookie = await signIn("staff@example.com");

  const response = await auth.handler(
    authRequest("update-user", { role: "manager" }, { cookie }),
  );

  expect(response.status).toBe(400);
  const user = await prisma.user.findUniqueOrThrow({
    where: { email: "staff@example.com" },
    select: { role: true },
  });
  expect(user.role).toBe("staff");
});

test("a signed-out visitor is refused", async () => {
  await expect(requireSession()).rejects.toMatchObject({
    status: 401,
    code: "UNAUTHENTICATED",
  });
});

test("staff are refused where a manager is required", async () => {
  requestHeaders.current = new Headers({
    cookie: await signIn("staff@example.com"),
  });

  await expect(requireRole("manager")).rejects.toMatchObject({
    status: 403,
    code: "FORBIDDEN",
  });
});

test("a manager passes the manager check", async () => {
  requestHeaders.current = new Headers({
    cookie: await signIn("manager@example.com"),
  });

  await expect(requireRole("manager")).resolves.toMatchObject({
    user: { role: "manager" },
  });
});

test("signing out ends the session", async () => {
  const cookie = await signIn("staff@example.com");

  const response = await post("sign-out", {}, { cookie });

  expect(response.status).toBe(200);
  requestHeaders.current = new Headers({ cookie });
  expect(await getSession()).toBeNull();
});

test("get-session is not served", async () => {
  const cookie = await signIn("staff@example.com");

  const response = await post("get-session", {}, { cookie });

  expect(response.status).toBe(404);
  expect(Object.keys(authRoute)).toEqual(["POST"]);
});

test("two users cannot share an email", async () => {
  await expect(
    createUser({
      email: "STAFF@example.com",
      name: "Copy",
      role: "staff",
      password: PASSWORD,
    }),
  ).rejects.toThrow("already exists");
});
