import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { CodexAuthError, LoginRequired, codexLogin } from "../index.ts";
import {
  ACCESS_TOKEN,
  ACCOUNT_ID,
  ORIGINATOR,
  emptyHome,
  homeHolding,
  loggedInHome,
} from "./homes.ts";

describe("reading a Plan Login", () => {
  it("returns the tokens of a valid auth.json", async () => {
    const home = await loggedInHome();

    const login = await codexLogin({ home, originator: ORIGINATOR }).current();

    expect(login).toEqual({ accessToken: ACCESS_TOKEN, accountId: ACCOUNT_ID });
  });

  it.each([
    ["no auth.json", emptyHome, "No login at"],
    ["an auth.json that is not JSON", () => homeHolding("{ not json"), "is not JSON"],
    [
      "an auth.json without ChatGPT tokens",
      () => homeHolding(JSON.stringify({ OPENAI_API_KEY: "sk-1" })),
      "holds no ChatGPT tokens",
    ],
  ])("asks for a new sign-in given %s", async (_, makeHome, reason) => {
    const home = await makeHome();

    const failure = await codexLogin({ home, originator: ORIGINATOR })
      .current()
      .catch((error: unknown) => error);

    expect(failure).toBeInstanceOf(LoginRequired);
    expect(failure).toBeInstanceOf(CodexAuthError);
    expect(failure).toMatchObject({
      kind: "login-required",
      home,
      command: `mkdir -p ${home} && CODEX_HOME=${home} codex login`,
    });
    expect(failure instanceof LoginRequired && failure.reason).toContain(reason);
    expect(failure instanceof LoginRequired && failure.message).toContain(join(home, "auth.json"));
  });

  it("quotes a home the shell would split in the command it gives", async () => {
    const home = join(await emptyHome(), "plan login");

    const failure = codexLogin({ home, originator: ORIGINATOR }).current();

    await expect(failure).rejects.toMatchObject({
      command: `mkdir -p '${home}' && CODEX_HOME='${home}' codex login`,
    });
  });

  it("rejects with the reason of a signal already aborted", async () => {
    const home = await loggedInHome();
    const reason = new Error("caller gave up");

    const failure = codexLogin({ home, originator: ORIGINATOR }).current(AbortSignal.abort(reason));

    await expect(failure).rejects.toBe(reason);
  });
});
