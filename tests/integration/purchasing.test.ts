import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, test, vi } from "vitest";
import { POST as ADD_RATE } from "@/app/api/fx-rates/route";
import { PATCH as SAVE_SETTING } from "@/app/api/reorder-settings/[variantId]/route";
import {
  DELETE as REMOVE_ITEM,
  PATCH as CHANGE_ITEM,
} from "@/app/api/supplier-items/[id]/route";
import { POST as ADD_ITEM } from "@/app/api/suppliers/[id]/items/route";
import {
  PATCH as CHANGE_SUPPLIER,
  POST as ADD_SUPPLIER,
} from "@/app/api/suppliers/route";
import { GET as SEARCH } from "@/app/api/variants/route";
import { prisma } from "@/db/client";
import { getFxRates } from "@/modules/purchasing/fx-rate-read";
import { addFxRate } from "@/modules/purchasing/fx-rate-write";
import { saveReorderSetting } from "@/modules/purchasing/reorder-setting-write";
import type { VariantSearchAnswer } from "@/modules/purchasing/supplier";
import {
  addSupplierItem,
  removeSupplierItem,
  updateSupplierItem,
} from "@/modules/purchasing/supplier-item-write";
import { getSupplier, listSuppliers } from "@/modules/purchasing/supplier-read";
import { createSupplier, updateSupplier } from "@/modules/purchasing/supplier-write";
import { signInAs } from "../support/session";
import { createVariant } from "../support/variants";

const APP_URL = "http://localhost:3000";

const { requestHeaders } = vi.hoisted(() => ({
  requestHeaders: { current: new Headers() },
}));
vi.mock("next/headers", () => ({
  headers: () => Promise.resolve(requestHeaders.current),
}));

type Session = Awaited<ReturnType<typeof signInAs>>;
let manager: Session;
let staff: Session;

const item = { unitCost: "4.35", cartonSize: 24, minimumOrder: 100, preferred: false };
const rate = { fromCurrency: "USD", toCurrency: "THB", rate: "35.1234" };
const setting = { safetyStock: 10, coverDays: 45 };
const supplierBody = (change = {}) => ({
  name: `Supplier ${randomUUID()}`,
  email: "orders@example.com",
  currency: "USD",
  leadTimeDays: 14,
  ...change,
});

function request(method: string, body?: unknown, origin = APP_URL) {
  return new Request(`${APP_URL}/api/test`, {
    method,
    headers: { origin },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}
const context = <Params>(params: Params) => ({ params: Promise.resolve(params) });

const routes = {
  addSupplier: (body: unknown = supplierBody(), origin?: string) =>
    ADD_SUPPLIER(request("POST", body, origin)),
  changeSupplier: (body: unknown, origin?: string) =>
    CHANGE_SUPPLIER(request("PATCH", body, origin)),
  addItem: (supplierId: string, body: unknown, origin?: string) =>
    ADD_ITEM(request("POST", body, origin), context({ id: supplierId })),
  changeItem: (id: string, body: unknown = item, origin?: string) =>
    CHANGE_ITEM(request("PATCH", body, origin), context({ id })),
  removeItem: (id: string, origin?: string) =>
    REMOVE_ITEM(request("DELETE", undefined, origin), context({ id })),
  saveSetting: (variantId: string, body: unknown = setting, origin?: string) =>
    SAVE_SETTING(request("PATCH", body, origin), context({ variantId })),
  addRate: (body: unknown = rate, origin?: string) =>
    ADD_RATE(request("POST", body, origin)),
  search: (search: string) =>
    SEARCH(new Request(`${APP_URL}/api/variants?${new URLSearchParams({ search })}`)),
};

async function idFrom(answer: Promise<Response>, status = 201) {
  const response = await answer;
  expect(response.status).toBe(status);
  expect(response.headers.get("Cache-Control")).toBe("no-store");
  return ((await response.json()) as { id: string }).id;
}

async function expectError(answer: Promise<Response>, status: number, code: string, field?: string) {
  const response = await answer;
  const { error } = (await response.json()) as {
    error: { code: string; fields: Record<string, string> };
  };
  expect([response.status, error.code]).toEqual([status, code]);
  if (field) expect(Object.keys(error.fields)).toEqual([field]);
}

const newSupplier = (change = {}) => idFrom(routes.addSupplier(supplierBody(change)));
const newItem = (supplierId: string, variantId: string, change = {}) =>
  idFrom(routes.addItem(supplierId, { variantId, ...item, ...change }));

beforeAll(async () => {
  manager = await signInAs("manager", "Purchasing manager");
  staff = await signInAs("staff", "Purchasing staff");
});
beforeEach(() => {
  requestHeaders.current = manager.headers;
});
afterAll(() => prisma.$disconnect());

describe("permissions", () => {
  async function everyWrite(origin?: string) {
    const supplierId = await newSupplier();
    const { id: variantId } = await createVariant();
    const itemId = await newItem(supplierId, variantId);
    return {
      supplierId,
      variantId,
      calls: [
        () => routes.addSupplier(supplierBody(), origin),
        () => routes.changeSupplier({ id: supplierId, ...supplierBody() }, origin),
        () => routes.addItem(supplierId, { variantId, ...item }, origin),
        () => routes.changeItem(itemId, { ...item, unitCost: "9" }, origin),
        () => routes.removeItem(itemId, origin),
        () => routes.saveSetting(variantId, setting, origin),
        () => routes.addRate(rate, origin),
      ],
    };
  }

  const state = async (supplierId: string) => ({
    supplier: await getSupplier(supplierId),
    suppliers: await prisma.supplier.count(),
    settings: await prisma.reorderSetting.count(),
    rates: await prisma.fxRate.count(),
  });

  test.each([
    ["staff", () => staff.headers, 403, "FORBIDDEN"],
    ["no session", () => new Headers(), 401, "UNAUTHENTICATED"],
  ])("%s changes nothing", async (_name, headers, status, code) => {
    const { calls, supplierId } = await everyWrite();
    const before = await state(supplierId);
    requestHeaders.current = headers();
    for (const call of calls) await expectError(call(), status, code);
    expect(await state(supplierId)).toEqual(before);
  });

  test("another origin changes nothing", async () => {
    const { calls, supplierId } = await everyWrite("https://attacker.example");
    const before = await state(supplierId);
    for (const call of calls) await expectError(call(), 403, "INVALID_ORIGIN");
    expect(await state(supplierId)).toEqual(before);
  });

  test("the modules refuse staff too", async () => {
    const id = randomUUID();
    const supplier = { name: "No", email: null, currency: "USD", leadTimeDays: 1 } as const;
    const values = { ...item, unitCost: BigInt(1) };
    const pair = { fromCurrency: "USD", toCurrency: "THB", rate: "1" } as const;
    for (const call of [
      () => createSupplier(staff.user, supplier),
      () => updateSupplier(staff.user, { id, ...supplier }),
      () => addSupplierItem(staff.user, id, { variantId: id, ...values }),
      () => updateSupplierItem(staff.user, id, values),
      () => removeSupplierItem(staff.user, id),
      () => saveReorderSetting(staff.user, id, setting),
      async () => addFxRate(staff.user, pair),
    ]) {
      await expect(call()).rejects.toMatchObject({ status: 403 });
    }
  });

  test("staff may search variants, and a visitor may not", async () => {
    requestHeaders.current = staff.headers;
    expect((await routes.search("")).status).toBe(200);
    requestHeaders.current = new Headers();
    await expectError(routes.search(""), 401, "UNAUTHENTICATED");
  });
});

describe("suppliers", () => {
  test("a supplier is created, listed and changed", async () => {
    const body = supplierBody({ email: null, leadTimeDays: null });
    const id = await idFrom(routes.addSupplier(body));
    expect(await listSuppliers()).toContainEqual({ id, ...body, itemCount: 0 });

    const change = { id, ...supplierBody({ currency: "GBP" }) };
    expect(await idFrom(routes.changeSupplier(change), 200)).toBe(id);
    expect(await getSupplier(id)).toEqual({ ...change, itemCount: 0, items: [] });
  });

  test("a name is used once", async () => {
    const { name } = supplierBody();
    await newSupplier({ name });
    const other = await newSupplier();
    await expectError(
      routes.addSupplier(supplierBody({ name })), 409, "SUPPLIER_NAME_USED", "name",
    );
    await expectError(
      routes.changeSupplier({ id: other, ...supplierBody({ name }) }),
      409, "SUPPLIER_NAME_USED", "name",
    );
  });

  test("an unknown supplier and invalid input are refused", async () => {
    await expectError(
      routes.changeSupplier({ id: randomUUID(), ...supplierBody() }), 404, "SUPPLIER_NOT_FOUND",
    );
    await expectError(routes.addSupplier(null), 400, "INVALID_INPUT");
    await expectError(
      routes.addSupplier(supplierBody({ currency: "EUR" })), 400, "INVALID_INPUT", "currency",
    );
    expect(await getSupplier(randomUUID())).toBeNull();
    expect(await getSupplier("not-an-id")).toBeNull();
  });

  test("the currency is locked while there are items", async () => {
    const body = supplierBody();
    const id = await idFrom(routes.addSupplier(body));
    const { id: variantId } = await createVariant();
    const itemId = await newItem(id, variantId);

    const change = { id, ...body, currency: "THB" };
    await expectError(
      routes.changeSupplier(change), 409, "SUPPLIER_CURRENCY_LOCKED", "currency",
    );
    await idFrom(routes.changeSupplier({ ...change, currency: "USD", leadTimeDays: 3 }), 200);

    expect((await routes.removeItem(itemId)).status).toBe(204);
    await idFrom(routes.changeSupplier(change), 200);
  });

  test("a currency change waits for an item that is being added", async () => {
    const body = supplierBody();
    const id = await idFrom(routes.addSupplier(body));
    const { id: variantId } = await createVariant();

    const change = await prisma.$transaction(async (tx) => {
      await tx.supplierItem.create({
        data: { supplierId: id, variantId, unitCostMinor: 435 },
      });
      const waiting = routes.changeSupplier({ id, ...body, currency: "THB" });
      await vi.waitFor(async () => {
        const [{ blocked }] = await prisma.$queryRaw<[{ blocked: number }]>`
          SELECT count(*)::int AS blocked FROM pg_stat_activity
          WHERE wait_event_type = 'Lock' AND query LIKE '%FROM suppliers%'`;
        expect(blocked).toBe(1);
      });
      return { waiting };
    });

    await expectError(change.waiting, 409, "SUPPLIER_CURRENCY_LOCKED");
  });
});

describe("supplier items", () => {
  test("an item shows its variant, cost and settings", async () => {
    const supplierId = await newSupplier();
    const variant = await createVariant({ sku: "TEE", productTitle: "Tee", variantTitle: "S" });
    const id = await newItem(supplierId, variant.id, { preferred: true });
    const view = {
      id,
      variant: { id: variant.id, sku: "TEE", productTitle: "Tee", variantTitle: "S" },
      ...item,
      preferred: true,
      safetyStock: 0,
      coverDays: 30,
    };
    expect((await getSupplier(supplierId))?.items).toEqual([view]);

    const change = { unitCost: "0.5", cartonSize: null, minimumOrder: 0, preferred: false };
    await idFrom(routes.changeItem(id, change), 200);
    await routes.saveSetting(variant.id);
    expect((await getSupplier(supplierId))?.items).toEqual([
      { ...view, ...change, unitCost: "0.50", ...setting },
    ]);
  });

  test("a repeated, unknown or deleted variant is refused", async () => {
    const supplierId = await newSupplier();
    const { id: variantId } = await createVariant();
    await newItem(supplierId, variantId);
    const add = (id: string, supplier = supplierId) =>
      routes.addItem(supplier, { variantId: id, ...item });

    await expectError(add(variantId), 409, "SUPPLIER_ITEM_EXISTS", "variantId");
    await expectError(add(randomUUID()), 404, "VARIANT_NOT_FOUND");
    const deleted = await createVariant({ deletedAt: new Date() });
    await expectError(add(deleted.id), 404, "VARIANT_NOT_FOUND");
    await expectError(add(variantId, randomUUID()), 404, "SUPPLIER_NOT_FOUND");
    await expectError(add(variantId, "1"), 400, "INVALID_INPUT", "id");
  });

  test("a refused item leaves the preferred supplier alone", async () => {
    const supplierId = await newSupplier();
    const { id: variantId } = await createVariant();
    const id = await newItem(supplierId, variantId, { preferred: true });
    await expectError(
      routes.addItem(supplierId, { variantId, ...item, preferred: true }),
      409, "SUPPLIER_ITEM_EXISTS",
    );
    expect(await prisma.supplierItem.findUnique({ where: { id } })).toMatchObject({
      preferred: true,
    });
  });

  test("an unknown item is refused", async () => {
    const id = randomUUID();
    await expectError(routes.changeItem(id), 404, "SUPPLIER_ITEM_NOT_FOUND");
    await expectError(
      routes.changeItem(id, { ...item, preferred: true }), 404, "SUPPLIER_ITEM_NOT_FOUND",
    );
    await expectError(routes.removeItem(id), 404, "SUPPLIER_ITEM_NOT_FOUND");
  });

  test("simultaneous choices leave one preferred supplier", async () => {
    const { id: variantId } = await createVariant();
    const suppliers = await Promise.all(Array.from({ length: 6 }, () => newSupplier()));
    const items = await Promise.all(
      suppliers.slice(0, 3).map((id) => newItem(id, variantId, { preferred: true })),
    );

    const answers = await Promise.all([
      ...items.flatMap((id) => [
        routes.changeItem(id, { ...item, preferred: true }),
        routes.changeItem(id, { ...item, preferred: true }),
      ]),
      ...suppliers
        .slice(3)
        .map((id) => routes.addItem(id, { variantId, ...item, preferred: true })),
    ]);

    expect(answers.map(({ status }) => status)).toEqual([
      ...Array<number>(6).fill(200),
      ...Array<number>(3).fill(201),
    ]);
    expect(
      await prisma.supplierItem.count({ where: { variantId, preferred: true } }),
    ).toBe(1);
  });
});

describe("reorder settings", () => {
  test("simultaneous first saves both succeed", async () => {
    const { id } = await createVariant();
    const answers = await Promise.all(
      Array.from({ length: 5 }, () => routes.saveSetting(id)),
    );
    expect(answers.map(({ status }) => status)).toEqual(Array(5).fill(200));
    expect(await answers[0].json()).toEqual(setting);
    expect(await prisma.reorderSetting.findMany({ where: { variantId: id } })).toEqual([
      { variantId: id, ...setting },
    ]);
  });

  test("an unknown or deleted variant and invalid input are refused", async () => {
    const deleted = await createVariant({ deletedAt: new Date() });
    await expectError(routes.saveSetting(randomUUID()), 404, "VARIANT_NOT_FOUND");
    await expectError(routes.saveSetting(deleted.id), 404, "VARIANT_NOT_FOUND");
    await expectError(
      routes.saveSetting(deleted.id, { ...setting, coverDays: -1 }),
      400, "INVALID_INPUT", "coverDays",
    );
  });
});

describe("exchange rates", () => {
  const current = async (from: string, to: string) =>
    (await getFxRates()).current.filter(
      ({ fromCurrency, toCurrency }) => fromCurrency === from && toCurrency === to,
    );

  test("the newest rate that has started counts", async () => {
    const pair = { fromCurrency: "GBP", toCurrency: "THB" };
    const add = (text: string, effectiveAt?: string) =>
      idFrom(routes.addRate({ ...pair, rate: text, effectiveAt }));
    const future = new Date(Date.now() + 86_400_000).toISOString();

    await add("44", "2026-01-01T00:00:00+07:00");
    const id = await add("45.5");
    await add("43", "2025-01-01T00:00:00Z");
    const later = await add("99", future);

    expect(await current("GBP", "THB")).toEqual([
      {
        id,
        ...pair,
        rate: "45.5",
        effectiveAt: expect.any(String),
        enteredBy: "Purchasing manager",
      },
    ]);
    expect(await current("THB", "GBP")).toEqual([]);
    expect((await getFxRates()).history[0]).toMatchObject({ id: later, effectiveAt: future });
  });

  test("of two rates with the same time, the one entered last counts", async () => {
    const effectiveAt = "2026-06-01T00:00:00.000Z";
    const pair = { fromCurrency: "THB", toCurrency: "USD", effectiveAt };
    await idFrom(routes.addRate({ ...pair, rate: "0.03" }));
    await idFrom(routes.addRate({ ...pair, rate: "0.00000001" }));

    expect(await current("THB", "USD")).toMatchObject([{ rate: "0.00000001" }]);
    const { history } = await getFxRates();
    expect(history.filter((row) => row.effectiveAt === effectiveAt)).toMatchObject([
      { rate: "0.00000001" },
      { rate: "0.03" },
    ]);
  });

  test("a rate of 0 is refused", async () => {
    await expectError(routes.addRate({ ...rate, rate: "0" }), 400, "INVALID_INPUT", "rate");
  });
});

describe("the variant search", () => {
  const search = async (text: string) =>
    ((await (await routes.search(text)).json()) as VariantSearchAnswer).variants;

  test("finds SKU and titles, and leaves out deleted variants", async () => {
    const key = randomUUID();
    const { id, sku, productTitle, variantTitle } = await createVariant({
      sku: `A_${key}`,
      productTitle: `Tee ${key}`,
    });
    const title = await createVariant({ variantTitle: `Size ${key}` });
    await createVariant({ sku: key, deletedAt: new Date() });

    expect((await search(key.toUpperCase())).map((variant) => variant.id).toSorted()).toEqual(
      [id, title.id].toSorted(),
    );
    expect(await search(`a_${key}`)).toEqual([{ id, sku, productTitle, variantTitle }]);
    expect(await search(`_${key.slice(1)}`)).toEqual([]);
  });

  test("gives at most 20", async () => {
    const key = randomUUID();
    await Promise.all(Array.from({ length: 21 }, () => createVariant({ sku: key })));
    expect(await search(key)).toHaveLength(20);
    await expectError(routes.search("x".repeat(101)), 400, "INVALID_INPUT", "search");
  });
});
