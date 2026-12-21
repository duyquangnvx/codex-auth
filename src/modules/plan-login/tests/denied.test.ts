import { chmod } from "node:fs/promises";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { CodexAuthError, LoginDenied, planLogin } from "../index.ts";
import { MODES_APPLY, ORIGINATOR, loggedInHome } from "./homes.ts";

const NO_ACCESS = 0o000;

describe.skipIf(!MODES_APPLY)("a Plan Login the file system denies", () => {
  it("is denied, not missing, when auth.json cannot be read", async () => {
    const home = await loggedInHome();
    await chmod(join(home, "auth.json"), NO_ACCESS);

    const failure = planLogin({ home, originator: ORIGINATOR }).current();

    await expect(failure).rejects.toThrow(LoginDenied);
    await expect(failure).rejects.toThrow(CodexAuthError);
    await expect(failure).rejects.toMatchObject({
      kind: "login-denied",
      home,
      reason: `Cannot read ${join(home, "auth.json")}: EACCES.`,
    });
  });
});
