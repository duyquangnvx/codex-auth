import { chmod } from "node:fs/promises";

import { describe, expect, it } from "vitest";

import { LoginDenied, LoginRequired, codexLogin } from "../index.ts";
import { HOUR, MODES_APPLY, ORIGINATOR, accessToken, homeWith, loginFile } from "./homes.ts";
import { tokenRoute } from "./token-route.ts";

const READ_ONLY = 0o555;

describe.skipIf(!MODES_APPLY)("refreshing a Plan Login in a home that refuses a write", () => {
  it("is denied before the refresh token is spent", async () => {
    const route = await tokenRoute(() => ({ body: { access_token: accessToken(HOUR) } }));
    const home = await homeWith(loginFile(accessToken(-HOUR)));
    await chmod(home, READ_ONLY);

    const failure = codexLogin({
      home,
      originator: ORIGINATOR,
      tokenURL: route.tokenURL,
    }).current();

    await expect(failure).rejects.toThrow(LoginDenied);
    await expect(failure).rejects.toMatchObject({ kind: "login-denied", home });
    expect(route.requests).toHaveLength(0);
  });

  it("asks for a new sign-in when the refreshed login cannot be saved", async () => {
    const home = await homeWith(loginFile(accessToken(-HOUR)));
    const route = await tokenRoute(async () => {
      await chmod(home, READ_ONLY);
      return { body: { access_token: accessToken(HOUR), refresh_token: "refresh-2" } };
    });

    const failure = codexLogin({
      home,
      originator: ORIGINATOR,
      tokenURL: route.tokenURL,
    }).current();

    await expect(failure).rejects.toThrow(LoginRequired);
    await expect(failure).rejects.toHaveProperty(
      "reason",
      expect.stringContaining("Cannot write in"),
    );
    expect(route.requests).toHaveLength(1);
  });

  it("uses a login that is not about to lapse without writing", async () => {
    const route = await tokenRoute(() => ({ status: 500, body: {} }));
    const good = accessToken(HOUR);
    const home = await homeWith(loginFile(good));
    await chmod(home, READ_ONLY);

    const login = await codexLogin({
      home,
      originator: ORIGINATOR,
      tokenURL: route.tokenURL,
    }).current();

    expect(login.accessToken).toBe(good);
  });
});
