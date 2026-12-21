import { mkdir, rm } from "node:fs/promises";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { CodexAuthError, LoginRequired, RefreshFailed, codexLogin } from "../index.ts";
import { HOUR, ORIGINATOR, accessToken, homeWith, loginFile, stored } from "./homes.ts";
import { type TokenReply, refused, tokenRoute } from "./token-route.ts";

async function refreshAgainst(reply: TokenReply) {
  const route = await tokenRoute(() => reply);
  const before = loginFile(accessToken(-HOUR));
  const home = await homeWith(before);
  const failure = await codexLogin({ home, originator: ORIGINATOR, tokenURL: route.tokenURL })
    .current()
    .catch((error: unknown) => error);
  return { failure, home, before, route };
}

describe("a refresh the token route turns down", () => {
  it.each([
    ["an expired refresh token", refused("refresh_token_expired")],
    ["a refresh token invalidated by a newer login", refused("refresh_token_invalidated", 400)],
    ["any 401", { status: 401, body: { error: "unauthorized" } }],
    ["a 400 invalid_grant", { status: 400, body: { error: "invalid_grant" } }],
    ["a code given at the top level", { status: 403, body: { code: "REFRESH_TOKEN_EXPIRED" } }],
  ])("asks for a new sign-in, and leaves the login alone, on %s", async (_, reply) => {
    const { failure, home, before } = await refreshAgainst(reply);

    expect(failure).toBeInstanceOf(LoginRequired);
    expect(failure).toMatchObject({ kind: "login-required", home });
    expect(failure instanceof LoginRequired && failure.reason).toContain(
      "could no longer be refreshed",
    );
    expect(await stored(home)).toEqual(before);
  });

  it.each([
    ["a 503", { status: 503, body: { error: "temporarily_unavailable" } }, 503],
    [
      "invalid_grant on a status other than 400",
      { status: 403, body: { error: "invalid_grant" } },
      403,
    ],
    ["an answer that is not JSON", { status: 502, raw: "<html>bad gateway</html>" }, 502],
  ])("fails as answered, with its status, on %s", async (_, reply, status) => {
    const { failure, home, before } = await refreshAgainst(reply);

    expect(failure).toBeInstanceOf(RefreshFailed);
    expect(failure).toBeInstanceOf(CodexAuthError);
    expect(failure).toMatchObject({
      kind: "refresh-failed",
      reach: { reached: true, answered: true, status },
    });
    expect(await stored(home)).toEqual(before);
  });

  it("fails as answered, with its status, when a refusal is cut off", async () => {
    const { failure } = await refreshAgainst({
      status: 503,
      partial: '{"error":',
      cutOff: Promise.resolve(),
    });

    expect(failure).toBeInstanceOf(RefreshFailed);
    expect(failure).toHaveProperty("reach", { reached: true, answered: true, status: 503 });
  });
});

describe("a refresh whose spent token cannot be replaced", () => {
  it.each([
    ["carries no access token", { body: { refresh_token: "refresh-2" } }, "does not recognise"],
    ["is not JSON", { raw: "<html>maintenance</html>" }, "does not recognise"],
    ["is cut off", { partial: '{"access_token":', cutOff: Promise.resolve() }, "cut off"],
  ])("asks for a new sign-in when the 200 answer %s", async (_, reply, detail) => {
    const { failure, home, before } = await refreshAgainst(reply);

    expect(failure).toBeInstanceOf(LoginRequired);
    expect(failure).toMatchObject({ kind: "login-required", home });
    expect(failure instanceof LoginRequired && failure.reason).toContain(
      "refresh token was spent and the new tokens could not be kept",
    );
    expect(failure instanceof LoginRequired && failure.reason).toContain(detail);
    expect(await stored(home)).toEqual(before);
  });

  it("asks for a new sign-in when the save fails for any reason", async () => {
    const home = await homeWith(loginFile(accessToken(-HOUR)));
    const route = await tokenRoute(async () => {
      const file = join(home, "auth.json");
      await rm(file);
      await mkdir(join(file, "blocker"), { recursive: true });
      return { body: { access_token: accessToken(HOUR), refresh_token: "refresh-2" } };
    });

    const failure = await codexLogin({ home, originator: ORIGINATOR, tokenURL: route.tokenURL })
      .current()
      .catch((error: unknown) => error);

    expect(failure).toBeInstanceOf(LoginRequired);
    expect(failure instanceof LoginRequired && failure.reason).toContain(
      "refresh token was spent and the new tokens could not be kept",
    );
    expect(route.requests).toHaveLength(1);
  });
});

describe("a refresh the token route cannot be connected to", () => {
  it("fails as unreached when the token route cannot be connected to", async () => {
    const route = await tokenRoute(() => ({ body: {} }));
    await route.close();
    const home = await homeWith(loginFile(accessToken(-HOUR)));

    const failure = codexLogin({
      home,
      originator: ORIGINATOR,
      tokenURL: route.tokenURL,
    }).current();

    await expect(failure).rejects.toThrow(RefreshFailed);
    await expect(failure).rejects.toHaveProperty("reach", { reached: false });
  });
});
