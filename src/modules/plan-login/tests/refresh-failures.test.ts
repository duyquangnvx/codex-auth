import { mkdir, rm } from "node:fs/promises";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { CodexAuthError, LoginRequired, RefreshFailed, codexLogin } from "../index.ts";
import { HOUR, ORIGINATOR, accessToken, homeWith, loginFile, stored } from "./homes.ts";
import { type TokenReply, refused, tokenRoute } from "./token-route.ts";

const MINUTE_MS = 60_000;
const DATE_PRECISION_MS = 1000;
const TEST_SLACK_MS = 5000;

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

describe("a refusal that says when to retry", () => {
  it("carries the delay retry-after-ms gives, in milliseconds", async () => {
    const { failure } = await refreshAgainst({
      status: 429,
      headers: { "retry-after-ms": "1500" },
      body: { error: "rate_limited" },
    });

    expect(failure).toHaveProperty("reach", {
      reached: true,
      answered: true,
      status: 429,
      retryAfterMs: 1500,
    });
  });

  it("carries the delay retry-after gives in seconds", async () => {
    const { failure } = await refreshAgainst({
      status: 503,
      headers: { "retry-after": "7" },
      body: { error: "temporarily_unavailable" },
    });

    expect(failure).toHaveProperty("reach.retryAfterMs", 7000);
  });

  it("carries the time left until the date retry-after gives", async () => {
    const at = new Date(Date.now() + MINUTE_MS);
    const { failure } = await refreshAgainst({
      status: 503,
      headers: { "retry-after": at.toUTCString() },
      body: { error: "temporarily_unavailable" },
    });

    const wait =
      failure instanceof RefreshFailed && failure.reach.reached && failure.reach.answered
        ? failure.reach.retryAfterMs
        : undefined;
    expect(wait).toBeGreaterThan(MINUTE_MS - DATE_PRECISION_MS - TEST_SLACK_MS);
    expect(wait).toBeLessThanOrEqual(MINUTE_MS);
  });

  it("prefers retry-after-ms to retry-after", async () => {
    const { failure } = await refreshAgainst({
      status: 429,
      headers: { "retry-after-ms": "250", "retry-after": "9" },
      body: { error: "rate_limited" },
    });

    expect(failure).toHaveProperty("reach.retryAfterMs", 250);
  });

  it.each([
    ["no delay header", {}],
    ["an empty retry-after", { "retry-after": "" }],
    ["a retry-after that is neither seconds nor a date", { "retry-after": "soon" }],
    ["a negative retry-after", { "retry-after": "-5" }],
    ["a retry-after-ms that is not a number", { "retry-after-ms": "later" }],
  ])("leaves the delay out on %s", async (_, headers) => {
    const { failure } = await refreshAgainst({
      status: 503,
      headers,
      body: { error: "temporarily_unavailable" },
    });

    expect(failure).toHaveProperty("reach", { reached: true, answered: true, status: 503 });
  });

  it("carries the delay when the refusal's body is cut off", async () => {
    const { failure } = await refreshAgainst({
      status: 503,
      headers: { "retry-after": "3" },
      partial: '{"error":',
      cutOff: Promise.resolve(),
    });

    expect(failure).toHaveProperty("reach", {
      reached: true,
      answered: true,
      status: 503,
      retryAfterMs: 3000,
    });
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
