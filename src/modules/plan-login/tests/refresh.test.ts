import { readdir, stat } from "node:fs/promises";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { codexLogin } from "../index.ts";
import {
  ACCOUNT_ID,
  HOUR,
  MINUTE,
  MODES_APPLY,
  ORIGINATOR,
  accessToken,
  homeWith,
  loginFile,
  stored,
} from "./homes.ts";
import { tokenRoute } from "./token-route.ts";

const OWNER_READ_WRITE = 0o600;

describe("refreshing a Plan Login about to lapse", () => {
  it("refreshes through the token route, returns the new token and saves it", async () => {
    const fresh = accessToken(HOUR, "fresh");
    const route = await tokenRoute(() => ({
      body: { access_token: fresh, refresh_token: "refresh-2", id_token: "id-2" },
    }));
    const home = await homeWith({ ...loginFile(accessToken(4 * MINUTE)), extra: "kept" });

    const login = await codexLogin({
      home,
      originator: ORIGINATOR,
      tokenURL: route.tokenURL,
    }).current();

    expect(login).toEqual({ accessToken: fresh, accountId: ACCOUNT_ID });
    expect(route.requests).toHaveLength(1);
    expect(route.requests[0]?.body).toEqual({
      client_id: "app_EMoamEEZ73f0CkXaXp7hrann",
      grant_type: "refresh_token",
      refresh_token: "refresh-1",
    });
    expect(route.requests[0]?.headers).toMatchObject({
      "content-type": "application/json",
      originator: ORIGINATOR,
    });
    const saved = await stored(home);
    expect(saved).toMatchObject({
      OPENAI_API_KEY: null,
      extra: "kept",
      tokens: {
        access_token: fresh,
        refresh_token: "refresh-2",
        id_token: "id-2",
        account_id: ACCOUNT_ID,
      },
    });
    expect(saved).not.toHaveProperty("last_refresh", "2026-09-29T00:00:00Z");
    expect(await readdir(home)).toEqual(["auth.json"]);
  });

  it.skipIf(!MODES_APPLY)("saves the refreshed login readable by its owner alone", async () => {
    const route = await tokenRoute(() => ({ body: { access_token: accessToken(HOUR) } }));
    const home = await homeWith(loginFile(accessToken(-HOUR)));

    await codexLogin({ home, originator: ORIGINATOR, tokenURL: route.tokenURL }).current();

    expect((await stat(join(home, "auth.json"))).mode & 0o777).toBe(OWNER_READ_WRITE);
  });

  it("keeps the stored refresh token when the token route does not rotate it", async () => {
    const fresh = accessToken(HOUR, "fresh");
    const route = await tokenRoute(() => ({ body: { access_token: fresh } }));
    const home = await homeWith(loginFile(accessToken(-HOUR)));

    await codexLogin({ home, originator: ORIGINATOR, tokenURL: route.tokenURL }).current();

    expect(await stored(home)).toMatchObject({
      tokens: { access_token: fresh, refresh_token: "refresh-1", id_token: "id-token-1" },
    });
  });

  it.each([
    ["more than 5 minutes from exp", accessToken(6 * MINUTE)],
    ["with no readable exp", "opaque-access-token"],
  ])("uses a token %s as it is", async (_, token) => {
    const route = await tokenRoute(() => ({ status: 500, body: {} }));
    const home = await homeWith(loginFile(token));

    const login = await codexLogin({
      home,
      originator: ORIGINATOR,
      tokenURL: route.tokenURL,
    }).current();

    expect(login.accessToken).toBe(token);
    expect(route.requests).toHaveLength(0);
  });
});
