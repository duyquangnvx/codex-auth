import { RuleTester } from "oxlint/plugins-dev";
import { describe, it } from "vitest";
import rule from "./no-process-env.js";

RuleTester.describe = describe;
RuleTester.it = it;

const ruleTester = new RuleTester({ languageOptions: { parserOptions: { lang: "ts" } } });
const filename = "/repo/src/server.ts";
const direct = [{ messageId: "direct" }];

ruleTester.run("no-process-env", rule, {
  valid: [
    { code: "const runner = os; const value = runner.env;", filename },
    { code: "const vars = globalThis.settings.env;", filename },
    { code: "import { env } from './env.ts'; const port = env.PORT;", filename },
    { code: "const port = process.argv[2];", filename },
    { code: "import { argv } from 'node:process'; const first = argv[2];", filename },
    { code: "const { argv } = process;", filename },
    { code: "const settings = { env: 1 }; const value = settings.env;", filename },
  ],
  invalid: [
    {
      code: "const port = process.env.PORT;",
      filename: "/repo/src/modules/env/index.ts",
      errors: [{ messageId: "direct" }],
    },
    {
      code: "const port = process.env.PORT;",
      filename: "/repo/src/main.ts",
      errors: [{ messageId: "direct" }],
    },
    {
      code: "const port = process.env.PORT;",
      filename: "/repo/src/env.ts",
      errors: [{ messageId: "direct" }],
    },
    {
      code: "const port = process.env.PORT;",
      filename: "/repo/src/modules/environment/index.ts",
      errors: [{ messageId: "direct" }],
    },
    {
      code: "const port = process.env.PORT;",
      filename: "/repo/src/server.ts",
      errors: [{ message: /Add a parameter/u }],
    },
    { code: 'const port = process["env"].PORT;', filename, errors: direct },
    {
      code: "import { env } from 'node:process'; const port = env.PORT;",
      filename,
      errors: direct,
    },
    { code: "import { env } from 'process'; const port = env.PORT;", filename, errors: direct },
    {
      code: "import { env as vars } from 'node:process'; const port = vars.PORT;",
      filename,
      errors: direct,
    },
    {
      code: "import proc from 'node:process'; const port = proc.env.PORT;",
      filename,
      errors: direct,
    },
    {
      code: "import * as proc from 'node:process'; const port = proc['env'].PORT;",
      filename,
      errors: direct,
    },
    { code: "const { env } = process;", filename, errors: direct },
    {
      code: "import proc from 'node:process'; const { env: vars } = proc;",
      filename,
      errors: direct,
    },
    { code: "const port = globalThis.process.env.PORT;", filename, errors: direct },
    { code: 'const port = globalThis["process"]["env"].PORT;', filename, errors: direct },
    { code: "const alias = process; const port = alias.env.PORT;", filename, errors: direct },
    {
      code: "const alias = process; const again = alias; const port = again.env.PORT;",
      filename,
      errors: direct,
    },
    { code: "const alias = process; const { env } = alias;", filename, errors: direct },
    {
      code: "const port = (await import('node:process')).env.PORT;",
      filename,
      errors: direct,
    },
    {
      code: "const proc = await import('node:process'); const port = proc.env.PORT;",
      filename,
      errors: direct,
    },
    { code: "const { env } = await import('process');", filename, errors: direct },
  ],
});
