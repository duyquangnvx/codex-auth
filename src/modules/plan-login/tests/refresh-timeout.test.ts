import { afterEach, describe, expect, it, vi } from "vitest";

import { RefreshFailed, codexLogin } from "../index.ts";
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
    expect(failure).toMatchObject({ kind: "refresh-failed", reached: true, answered: false });
    expect(failure instanceof Error && failure.message).toContain("30 seconds");
    expect(route.requests).toHaveLength(1);
    expect(await stored(home)).toEqual(before);
    silent.release();
  });
});
