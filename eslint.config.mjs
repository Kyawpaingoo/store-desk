import comments from "@eslint-community/eslint-plugin-eslint-comments";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";
import reactHooks from "eslint-plugin-react-hooks";
import { defineConfig, globalIgnores } from "eslint/config";

const reactHooksRules = Object.fromEntries(
  Object.keys(reactHooks.configs.flat.recommended.rules).map((rule) => [
    rule,
    "error",
  ]),
);

const restrictedImports = [
  {
    name: "next/legacy/image",
    message: "Use next/image.",
  },
  {
    name: "next/cache",
    importNames: [
      "unstable_noStore",
      "unstable_cacheLife",
      "unstable_cacheTag",
    ],
    message: "Use connection(), cacheLife or cacheTag.",
  },
  {
    name: "react-dom",
    importNames: ["useFormState"],
    message: "Use useActionState from react.",
  },
];

const restrictedSyntax = [
  {
    selector:
      ":matches(ImportSpecifier[imported.name='forwardRef'], MemberExpression[object.name='React'][property.name='forwardRef'])",
    message: "Pass ref as a normal prop.",
  },
  {
    selector:
      ":matches(Identifier[name=/^\\$(query|execute)RawUnsafe$/], Literal[value=/^\\$(query|execute)RawUnsafe$/])",
    message: "Use the tagged $queryRaw or $executeRaw.",
  },
  {
    selector: "MemberExpression[object.name='Prisma'][property.name='raw']",
    message: "Prisma.raw does not escape its input. Use Prisma.sql.",
  },
  {
    selector:
      "ExportNamedDeclaration VariableDeclarator[id.name=/^(runtime|preferredRegion)$/]",
    message: "Remove this export. Cache Components does not allow it.",
  },
  {
    selector:
      "ExportNamedDeclaration > :matches(FunctionDeclaration[id.name='middleware'], VariableDeclaration > VariableDeclarator[id.name='middleware'], ExportSpecifier[exported.name='middleware'])",
    message: "Export proxy from src/proxy.ts.",
  },
  {
    selector:
      "ExportNamedDeclaration VariableDeclarator[id.name='metadata'] > ObjectExpression > Property[key.name=/^(viewport|themeColor|colorScheme)$/]",
    message: "Use export const viewport.",
  },
  {
    selector:
      "JSXOpeningElement[name.name='Image'] > JSXAttribute[name.name='priority']",
    message: 'Use preload, or loading="eager".',
  },
  {
    selector:
      "JSXOpeningElement[name.name='Image'] > JSXAttribute[name.name='onLoadingComplete']",
    message: "Use onLoad.",
  },
  {
    selector:
      "JSXOpeningElement > JSXMemberExpression[object.name=/Context$/][property.name='Provider']",
    message: "Render <Context value={...}>.",
  },
  {
    selector: "CallExpression[callee.name='revalidateTag'][arguments.length=1]",
    message: "Use revalidateTag(tag, 'max'), or updateTag(tag).",
  },
  {
    selector: "Property[key.name='images'] Property[key.name='domains']",
    message: "Use images.remotePatterns.",
  },
  {
    selector: "Property[key.name=/^(compareQuantity|ignoreCompareQuantity)$/]",
    message: "Use changeFromQuantity.",
  },
  {
    selector:
      ":matches(TemplateElement[value.raw=/\\b(currentBulkOperation|compareQuantity|ignoreCompareQuantity)\\b/], Literal[value=/\\b(currentBulkOperation|compareQuantity|ignoreCompareQuantity)\\b/])",
    message: "Use bulkOperation(id:) or changeFromQuantity.",
  },
];

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    linterOptions: { reportUnusedDisableDirectives: "error" },
    plugins: { "@eslint-community/eslint-comments": comments },
    rules: {
      ...reactHooksRules,
      "no-warning-comments": [
        "error",
        { terms: ["todo", "fixme", "xxx", "hack"], location: "anywhere" },
      ],
      "no-restricted-imports": ["error", { paths: restrictedImports }],
      "no-restricted-syntax": ["error", ...restrictedSyntax],
      "@eslint-community/eslint-comments/require-description": "error",
      "@eslint-community/eslint-comments/no-unlimited-disable": "error",
      "@eslint-community/eslint-comments/no-restricted-disable": [
        "error",
        "react-hooks/*",
        "!react-hooks/incompatible-library",
        "@eslint-community/eslint-comments/*",
      ],
    },
  },
  {
    files: ["**/*.{ts,tsx,mts}"],
    languageOptions: { parserOptions: { projectService: true } },
    rules: { "@typescript-eslint/no-deprecated": "error" },
  },
  {
    // The selectors above contain the names they ban.
    files: ["eslint.config.mjs"],
    rules: { "no-restricted-syntax": "off" },
  },
  {
    files: ["middleware.*", "src/middleware.*"],
    rules: {
      "no-restricted-syntax": [
        "error",
        { selector: "Program", message: "Rename this file to proxy.ts." },
      ],
    },
  },
  globalIgnores([
    ".github/modernize/**",
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    "src/db/generated/**",
    "playwright-report/**",
    "test-results/**",
  ]),
]);

export default eslintConfig;
