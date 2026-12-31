import { defineConfig } from "oxlint";

const MAX_LINES = 500;

const LICENSE = "([^]*\\n)?[\\s*!]*(SPDX-License-Identifier:|Copyright (\\([cC]\\)|©|\\d{4}))";
const TOOL_COMMENTS = [
  "(oxlint|eslint)-(disable|enable)\\b",
  "(oxfmt|prettier)-ignore\\b",
  "(v8|c8|istanbul) ignore\\b",
  "@ts-expect-error",
  "@vitest-",
  "@jsx",
  "@vite-ignore",
  "(webpack|turbopack)[A-Z][A-Za-z]*:",
  "[#@]__[A-Z_]+__",
  "/ <reference ",
];

const CONFIGURATION =
  "This library takes its configuration from its caller, never from process.env. Add a parameter to the Entry point the caller passes instead.";
const FUNCTION_COMPONENT = "Type props with a named type on a plain function component.";

const MODULE_INTERNALS = { element: { type: "module", fileInternalPath: "*/**" } };
const TESTS = { file: { categories: "test" } };

export default defineConfig({
  plugins: ["typescript", "unicorn", "oxc", "import", "vitest", "node"],
  jsPlugins: ["eslint-plugin-boundaries", "eslint-plugin-no-comments"],
  categories: { correctness: "error", suspicious: "error" },
  options: { typeAware: true, reportUnusedDisableDirectives: "error" },
  settings: {
    "import/resolver": {
      typescript: {
        project: ["tsconfig.json", "{apps,packages}/*/tsconfig.json"],
        noWarnOnMultipleProjects: true,
      },
    },
    "boundaries/elements": [
      {
        type: "module",
        pattern: "**/src/modules/*",
        capture: ["path", "name"],
        partialMatch: false,
      },
    ],
    "boundaries/files": [
      {
        pattern: ["**/src/modules/*/tests/**", "**/src/modules/**/*.test.{ts,tsx}"],
        category: "test",
      },
      { pattern: "**", category: "code" },
    ],
  },
  rules: {
    "no-comments/disallowComments": [
      "error",
      {
        allow: ["\\*", "/usr/bin/env", LICENSE, ...TOOL_COMMENTS],
      },
    ],
    "import/no-unassigned-import": ["error", { allow: ["**/*.{css,scss,sass,less}"] }],
    "import/extensions": [
      "error",
      {
        checkTypeImports: true,
        pattern: { js: "never", jsx: "never", mjs: "never", cjs: "never" },
        pathGroupOverrides: [
          { pattern: "{.,..}/**", action: "enforce" },
          { pattern: "**", action: "ignore" },
        ],
      },
    ],
    "no-restricted-properties": [
      "error",
      { object: "process", property: "env", message: CONFIGURATION },
      { object: "globalThis", property: "process", message: CONFIGURATION },
      { object: "global", property: "process", message: CONFIGURATION },
    ],
    "no-restricted-imports": [
      "error",
      { name: "process", message: CONFIGURATION },
      { name: "node:process", message: CONFIGURATION },
    ],
    "max-lines": ["error", { max: MAX_LINES }],
    "no-empty": ["error", { allowEmptyCatch: false }],
    "no-console": "error",
    "preserve-caught-error": ["error", { requireCatchParameter: true }],
    "typescript/ban-ts-comment": [
      "error",
      { "ts-expect-error": "allow-with-description", "ts-ignore": true },
    ],
    /** It refuses an exhaustive `switch`; `noImplicitReturns` of `tsc` reports a missing return. */
    "typescript/consistent-return": "off",
    "typescript/no-explicit-any": "error",
    "typescript/no-floating-promises": "error",
    "typescript/no-restricted-types": [
      "error",
      {
        types: {
          FC: FUNCTION_COMPONENT,
          FunctionComponent: FUNCTION_COMPONENT,
          "React.FC": FUNCTION_COMPONENT,
          "React.FunctionComponent": FUNCTION_COMPONENT,
        },
      },
    ],
    "typescript/no-unnecessary-type-parameters": "error",
    "typescript/no-unsafe-argument": "error",
    "typescript/no-unsafe-assignment": "error",
    "typescript/no-unsafe-call": "error",
    "typescript/no-unsafe-member-access": "error",
    "typescript/no-unsafe-return": "error",
    "typescript/only-throw-error": "error",
    "typescript/switch-exhaustiveness-check": "error",
    "vitest/no-disabled-tests": "error",
    "vitest/no-focused-tests": "error",
    "boundaries/dependencies": [
      "error",
      {
        default: "allow",
        checkInternals: true,
        checkAllOrigins: true,
        policies: [
          {
            disallow: { to: MODULE_INTERNALS },
            message:
              "Import the {{to.element.captured.name}} Module only through an Entry point, a file at src/modules/{{to.element.captured.name}}/; its subfolders are private. Export what callers need from an Entry point.",
          },
          { allow: { dependency: { relationship: { to: "internal" } } } },
          {
            disallow: { to: TESTS },
            message:
              "Only tests import a tests/ folder. Move what this code needs into the Module's lib/ and export it from an Entry point.",
          },
          {
            from: TESTS,
            disallow: { to: MODULE_INTERNALS },
            message:
              "Tests import only Entry points, the files at a Module's root, of any Module and their own Module's tests/ fixtures; lib/ and other Modules' tests/ are private. Test through the Entry point callers use.",
          },
          {
            from: TESTS,
            allow: {
              to: {
                element: {
                  type: "module",
                  captured: { name: "{{from.element.captured.name}}" },
                  fileInternalPath: "tests/**",
                },
              },
            },
          },
        ],
      },
    ],
  },
  overrides: [{ files: ["**/src/modules/**"], rules: { "import/no-cycle": "error" } }],
});
