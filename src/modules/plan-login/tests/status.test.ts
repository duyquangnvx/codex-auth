import { chmod, readdir } from "node:fs/promises";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { LoginDenied, LoginRequired, codexLogin } from "../index.ts";
import { MODES_APPLY, ORIGINATOR, emptyHome, loggedInHome } from "./homes.ts";

const READ_ONLY = 0o555;
const NO_ACCESS = 0o000;

describe("the status of a Plan Login", () => {
  it("is ready for a valid auth.json", async () => {
    const home = await loggedInHome();

    const status = await codexLogin({ home, originator: ORIGINATOR }).status();

    expect(status).toEqual({ state: "ready", path: join(home, "auth.json") });
  });

  it("is missing, with the error a read would throw, when there is no login", async () => {
    const home = await emptyHome();

    const status = await codexLogin({ home, originator: ORIGINATOR }).status();

    expect(status).toMatchObject({ state: "missing", path: join(home, "auth.json") });
    expect(status.state === "missing" && status.error).toBeInstanceOf(LoginRequired);
  });

  it("checks the save of a home that takes one and leaves nothing behind", async () => {
    const home = await loggedInHome();

    const status = await codexLogin({ home, originator: ORIGINATOR }).status({ checkSave: true });

    expect(status.state).toBe("ready");
    expect(await readdir(home)).toEqual(["auth.json"]);
  });
});

describe.skipIf(!MODES_APPLY)("the status of a Plan Login the file system denies", () => {
  it("is denied when auth.json cannot be read", async () => {
    const home = await loggedInHome();
    await chmod(join(home, "auth.json"), NO_ACCESS);

    const status = await codexLogin({ home, originator: ORIGINATOR }).status();

    expect(status).toMatchObject({ state: "denied", path: join(home, "auth.json") });
    expect(status.state === "denied" && status.error).toBeInstanceOf(LoginDenied);
  });

  it("is denied when asked to check the save of a home that refuses a write", async () => {
    const home = await loggedInHome();
    await chmod(home, READ_ONLY);

    const status = await codexLogin({ home, originator: ORIGINATOR }).status({ checkSave: true });

    expect(status).toMatchObject({ state: "denied", error: { home } });
    expect(status.state === "denied" && status.error).toBeInstanceOf(LoginDenied);
  });

  it("is ready in a home that refuses a write when the save is not checked", async () => {
    const home = await loggedInHome();
    await chmod(home, READ_ONLY);

    const status = await codexLogin({ home, originator: ORIGINATOR }).status();

    expect(status.state).toBe("ready");
  });
});
