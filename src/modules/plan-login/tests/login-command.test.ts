import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { loginCommand } from "../index.ts";
import { emptyHome } from "./homes.ts";

describe("the command that creates a Plan Login", () => {
  it("runs codex login with CODEX_HOME set to the home, created owner-only", async () => {
    const home = join(await emptyHome(), "plan");

    expect(loginCommand(home)).toEqual({
      argv: ["codex", "login"],
      env: { CODEX_HOME: home },
      mkdirMode: 0o700,
    });
  });

  it("points CODEX_HOME at the absolute home when given a relative one", () => {
    expect(loginCommand("plan-home").env.CODEX_HOME).toBe(join(process.cwd(), "plan-home"));
  });
});
