import { afterEach, describe, expect, it, vi } from "vitest";

import { LoginRequired, RefreshFailed, codexLogin } from "../index.ts";
import { HOUR, ORIGINATOR, accessToken, homeWith, loginFile, stored } from "./homes.ts";
import { heldReply, tokenRoute } from "./token-route.ts";

const REFRESH_TIMEOUT_MS = 30_000;
const CLOCK_STEP_MS = 100;
const BEFORE_TIMEOUT_MS = REFRESH_TIMEOUT_MS - CLOCK_STEP_MS;

afterEach(() => {
  vi.useRealTimers();
});

function watched(work: Promise<unknown>): { outcome: Promise<unknown>; settled: () => boolean } {
  let done = false;
  const outcome = work
    .catch((error: unknown) => error)
    .finally(() => {
      done = true;
    });
  return { outcome, settled: () => done };
}

async function advance(ms: number, done: () => boolean): Promise<void> {
  for (let elapsed = 0; !done() && elapsed < ms; elapsed += CLOCK_STEP_MS) {
    await vi.advanceTimersByTimeAsync(CLOCK_STEP_MS);
    await new Promise((resolve) => setImmediate(resolve));
  }
}

async function stalledBody(status: number) {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  const stall = Promise.withResolvers<void>();
  const sent = Promise.withResolvers<void>();
  const route = await tokenRoute(() => ({
    status,
    partial: '{"access',
    cutOff: stall.promise,
    onSent: () => sent.resolve(),
  }));
  const before = loginFile(accessToken(-HOUR));
  const home = await homeWith(before);

  const call = watched(
    codexLogin({ home, originator: ORIGINATOR, tokenURL: route.tokenURL }).current(),
  );
  await sent.promise;
  await advance(BEFORE_TIMEOUT_MS, call.settled);
  const settledBeforeTimeout = call.settled();
  await advance(REFRESH_TIMEOUT_MS, call.settled);
  stall.resolve();
  return { failure: await call.outcome, settledBeforeTimeout, home, before };
}

describe("a refresh the token route never answers", () => {
  it("fails as reached but unanswered after 30 seconds, and keeps the login", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    const silent = heldReply({ body: { access_token: accessToken(HOUR, "late") } });
    const route = await tokenRoute(silent.handler);
    const before = loginFile(accessToken(-HOUR));
    const home = await homeWith(before);

    const call = watched(
      codexLogin({ home, originator: ORIGINATOR, tokenURL: route.tokenURL }).current(),
    );
    await silent.wasAsked;
    await advance(BEFORE_TIMEOUT_MS, call.settled);
    const settledBeforeTimeout = call.settled();
    await advance(REFRESH_TIMEOUT_MS, call.settled);

    expect(settledBeforeTimeout).toBe(false);
    const failure = await call.outcome;
    expect(failure).toBeInstanceOf(RefreshFailed);
    expect(failure).toMatchObject({
      kind: "refresh-failed",
      reach: { reached: true, answered: false },
    });
    expect(failure instanceof Error && failure.message).toContain("30 seconds");
    expect(route.requests).toHaveLength(1);
    expect(await stored(home)).toEqual(before);
    silent.release();
  });

  it("fails as reached but unanswered when a refusal's body stalls past 30 seconds", async () => {
    const { failure, settledBeforeTimeout, home, before } = await stalledBody(503);

    expect(settledBeforeTimeout).toBe(false);
    expect(failure).toBeInstanceOf(RefreshFailed);
    expect(failure).toHaveProperty("reach", { reached: true, answered: false });
    expect(failure instanceof Error && failure.message).toContain("30 seconds");
    expect(await stored(home)).toEqual(before);
  });

  it("asks for a new sign-in when a 200 answer's body stalls past 30 seconds", async () => {
    const { failure, settledBeforeTimeout } = await stalledBody(200);

    expect(settledBeforeTimeout).toBe(false);
    expect(failure).toBeInstanceOf(LoginRequired);
    expect(failure instanceof LoginRequired && failure.reason).toContain(
      "refresh token was spent and the new tokens could not be kept",
    );
    expect(failure instanceof LoginRequired && failure.reason).toContain("30 seconds");
  });
});
