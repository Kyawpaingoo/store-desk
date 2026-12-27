import {
  type ASTVisitor,
  GraphQLError,
  type GraphQLSchema,
  NoDeprecatedCustomRule,
  type ValidationContext,
  getNamedType,
  parse,
  specifiedRules,
  validate,
} from "graphql";
import ts from "typescript";

const TAG = "graphql";

// Shopify's docs call reads through InventoryLevel deprecated, but the 2026-10 schema does
// not mark it. docs/rules/no-deprecated.md lists the one file that may use it.
const INVENTORY_LEVEL = /^InventoryLevel(Connection|Edge)?$/;
const INVENTORY_LEVEL_FILE = "src/modules/shopify/inventory-read.ts";

export interface Operation {
  file: string;
  line: number;
  document: string;
}

export interface Problem {
  file: string;
  line: number;
  message: string;
}

export function findOperations(file: string, source: string) {
  const operations: Operation[] = [];
  const problems: Problem[] = [];
  const tree = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true);
  const lineOf = (node: ts.Node) =>
    tree.getLineAndCharacterOfPosition(node.getStart()).line + 1;

  function visit(node: ts.Node) {
    if (ts.isTaggedTemplateExpression(node) && node.tag.getText() === TAG) {
      if (ts.isNoSubstitutionTemplateLiteral(node.template)) {
        operations.push({
          file,
          line: lineOf(node),
          document: node.template.rawText ?? node.template.text,
        });
      } else {
        problems.push({
          file,
          line: lineOf(node),
          message: "An operation cannot be checked when it contains ${...}.",
        });
      }
      return;
    }

    if (ts.isImportSpecifier(node) && node.propertyName?.text === TAG) {
      problems.push({
        file,
        line: lineOf(node),
        message: `Import ${TAG} under its own name, so its operations are found.`,
      });
    }
    ts.forEachChild(node, visit);
  }

  visit(tree);
  return { operations, problems };
}

export function checkOperation(
  schema: GraphQLSchema,
  { file, line, document }: Operation,
): Problem[] {
  const rules = [...specifiedRules, NoDeprecatedCustomRule];
  if (file !== INVENTORY_LEVEL_FILE) rules.push(NoInventoryLevelRule);

  try {
    return validate(schema, parse(document), rules).map(toProblem);
  } catch (error) {
    if (error instanceof GraphQLError) return [toProblem(error)];
    throw error;
  }

  function toProblem({ message, locations }: GraphQLError) {
    return { file, line: line + (locations?.[0]?.line ?? 1) - 1, message };
  }
}

function NoInventoryLevelRule(context: ValidationContext): ASTVisitor {
  return {
    Field(node) {
      const type = getNamedType(context.getType());
      const owner = context.getParentType();
      if (
        INVENTORY_LEVEL.test(type?.name ?? "") ||
        INVENTORY_LEVEL.test(owner?.name ?? "")
      ) {
        context.reportError(
          new GraphQLError(
            `The field ${node.name.value} reads InventoryLevel, which is deprecated. Only ${INVENTORY_LEVEL_FILE} may use it.`,
            { nodes: node },
          ),
        );
      }
    },
  };
}
