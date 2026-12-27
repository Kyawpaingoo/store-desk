import { buildSchema } from "graphql";
import { expect, test } from "vitest";
import { checkOperation, findOperations } from "./shopify-operations";

const schema = buildSchema(`
  type Query { item(id: ID, sku: String @deprecated(reason: "Use id.")): Item }
  type Mutation { save(input: SaveInput!): Item }
  type Item { id: ID, old: String @deprecated(reason: "Use id."), level: InventoryLevel }
  type InventoryLevel { id: ID }
  input SaveInput { id: ID, old: String @deprecated(reason: "Use id.") }
`);

const check = (document: string, file = "src/a.ts") =>
  checkOperation(schema, { file, line: 10, document }).map(
    ({ line, message }) => `${line} ${message}`,
  );

test("a valid operation passes", () => {
  expect(check("query A { item(id: 1) { id } }")).toEqual([]);
});

test.each([
  ["a deprecated field", "query A { item { old } }"],
  ["a deprecated argument", 'query A { item(sku: "A") { id } }'],
  ["a deprecated input field", 'mutation A { save(input: { old: "A" }) { id } }'],
])("%s fails", (_name, document) => {
  expect(check(document)).toEqual([expect.stringContaining("deprecated")]);
});

test("an unknown field fails on its own line", () => {
  expect(check("query A {\n  item { nope }\n}")).toEqual([
    expect.stringMatching(/^11 .*nope/),
  ]);
});

test("a syntax error is a problem, not a crash", () => {
  expect(check("query A {")).toEqual([expect.stringContaining("Syntax Error")]);
});

test("InventoryLevel is allowed in its one file only", () => {
  const document = "query A { item { level { id } } }";
  expect(check(document)).toHaveLength(2);
  expect(check(document, "src/modules/shopify/inventory-read.ts")).toEqual([]);
});

test("tagged operations are found with their line", () => {
  const { operations, problems } = findOperations(
    "src/a.ts",
    "\nconst A = graphql`query A { item { id } }`;",
  );
  expect(operations).toEqual([
    { file: "src/a.ts", line: 2, document: "query A { item { id } }" },
  ]);
  expect(problems).toEqual([]);
});

test.each([
  "const A = graphql`query A { item { ${fields} } }`;",
  'import { graphql as gql } from "./graphql-document";',
])("an operation that cannot be checked is a problem: %s", (source) => {
  expect(findOperations("src/a.ts", source).problems).toHaveLength(1);
});
