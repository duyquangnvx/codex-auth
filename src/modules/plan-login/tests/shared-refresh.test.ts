import { relative } from "node:path";

import { describe, expect, it } from "vitest";

import { RefreshFailed, codexLogin } from "../index.ts";
import { ACCOUNT_ID, HOUR, ORIGINATOR, accessToken, homeWith, loginFile, stored } from "./homes.ts";
import { heldReply, tokenRoute } from "./token-route.ts";

describe("refreshes that overlap within one process", () => {
  it("sends one refresh for two instances made for the same home written differently", async () => {
    const fresh = accessToken(HOUR, "fresh");
    const held = heldReply({ body: { access_token: fresh, refresh_token: "refresh-2" } });
    const route = await tokenRoute(held.handler);
    const home = await homeWith(loginFile(accessToken(-HOUR)));
    const options = { originator: ORIGINATOR, tokenURL: route.tokenURL };

    const first = codexLogin({ ...options, home }).current();
    await held.wasAsked;
    const second = codexLogin({ ...options, home: relative(process.cwd(), home) }).current();
    held.release();

    const expected = { accessToken: fresh, accountId: ACCOUNT_ID };
    expect(await Promise.all([first, second])).toEqual([expected, expected]);
    expect(route.requests).toHaveLength(1);
  });

  it("lets a caller whose signal aborts stop waiting while the refresh runs on to its save", async () => {
    const fresh = accessToken(HOUR, "fresh");
    const held = heldReply({ body: { access_token: fresh, refresh_token: "refresh-2" } });
    const route = await tokenRoute(held.handler);
    const home = await homeWith(loginFile(accessToken(-HOUR)));
    const login = codexLogin({ home, originator: ORIGINATOR, tokenURL: route.tokenURL });
    const controller = new AbortController();
    const reason = new Error("caller gave up");

    const call = login.current(controller.signal);
    await held.wasAsked;
    controller.abort(reason);

    await expect(call).rejects.toBe(reason);
    held.release();
    await expect
      .poll(async () => stored(home))
      .toMatchObject({ tokens: { access_token: fresh, refresh_token: "refresh-2" } });
    expect(await login.current()).toEqual({ accessToken: fresh, accountId: ACCOUNT_ID });
    expect(route.requests).toHaveLength(1);
  });

  it("refreshes again on the next call after a refresh fails", async () => {
    const fresh = accessToken(HOUR, "fresh");
    const replies = [{ status: 500, body: {} }, { body: { access_token: fresh } }];
    const route = await tokenRoute(
      () => replies[route.requests.length - 1] ?? { status: 500, body: {} },
    );
    const home = await homeWith(loginFile(accessToken(-HOUR)));
    const login = codexLogin({ home, originator: ORIGINATOR, tokenURL: route.tokenURL });

    await expect(login.current()).rejects.toBeInstanceOf(RefreshFailed);
    expect(await login.current()).toEqual({ accessToken: fresh, accountId: ACCOUNT_ID });
    expect(route.requests).toHaveLength(2);
  });
});
