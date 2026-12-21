import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";

import { afterEach, describe, expect, it, vi } from "vitest";

import { LoginRequired, codexLogin } from "../index.ts";
import { ACCOUNT_ID, HOUR, ORIGINATOR, accessToken, homeWith, loginFile } from "./homes.ts";
import { refused, tokenRoute } from "./token-route.ts";

const WINNER_WAIT_MS = 1000;
const CLOCK_STEP_MS = 50;

vi.mock("node:fs/promises", async (original) => {
  const fs = await original<typeof import("node:fs/promises")>();
  return { ...fs, readFile: vi.fn<typeof fs.readFile>(fs.readFile) };
});

afterEach(() => {
  vi.useRealTimers();
});

function reads(home: string): Promise<unknown>[] {
  const file = join(home, "auth.json");
  const { calls, results } = vi.mocked(readFile).mock;
  return results.flatMap((result, index) =>
    calls[index]?.[0] === file ? [Promise.resolve(result.value)] : [],
  );
}

async function untilReadsSettle(home: string): Promise<void> {
  await Promise.allSettled(reads(home));
  await new Promise((resolve) => setImmediate(resolve));
}

async function untilRead(home: string, count: number): Promise<void> {
  while (reads(home).length < count) await new Promise((resolve) => setImmediate(resolve));
  await untilReadsSettle(home);
}

function watched(work: Promise<unknown>): { outcome: Promise<unknown>; settled: () => boolean } {
  let done = false;
  const outcome = work
    .catch((error: unknown) => error)
    .finally(() => {
      done = true;
    });
  return { outcome, settled: () => done };
}

async function advanceAfterReads(home: string, ms: number, done: () => boolean): Promise<void> {
  for (let elapsed = 0; !done() && elapsed < ms; elapsed += CLOCK_STEP_MS) {
    await vi.advanceTimersByTimeAsync(CLOCK_STEP_MS);
    await untilReadsSettle(home);
  }
}

async function save(home: string, auth: Record<string, unknown>): Promise<void> {
  await writeFile(join(home, "auth.json"), JSON.stringify(auth));
}

describe("a refresh token another process already spent", () => {
  it("returns the tokens the other process saved", async () => {
    const winner = accessToken(HOUR, "winner");
    const home = await homeWith(loginFile(accessToken(-HOUR), "refresh-1"));
    const route = await tokenRoute(async () => {
      await save(home, loginFile(winner, "refresh-2"));
      return refused("refresh_token_reused");
    });

    const login = await codexLogin({
      home,
      originator: ORIGINATOR,
      tokenURL: route.tokenURL,
    }).current();

    expect(login).toEqual({ accessToken: winner, accountId: ACCOUNT_ID });
    expect(route.requests).toHaveLength(1);
  });

  it("waits for the other process's save when the refusal arrives first", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    const winner = accessToken(HOUR, "winner");
    const home = await homeWith(loginFile(accessToken(-HOUR), "refresh-1"));
    const route = await tokenRoute(() => refused("refresh_token_reused"));

    const call = watched(
      codexLogin({ home, originator: ORIGINATOR, tokenURL: route.tokenURL }).current(),
    );
    await untilRead(home, 2);
    await advanceAfterReads(home, WINNER_WAIT_MS / 2, call.settled);
    await save(home, loginFile(winner, "refresh-2"));
    await advanceAfterReads(home, WINNER_WAIT_MS, call.settled);

    expect(await call.outcome).toEqual({ accessToken: winner, accountId: ACCOUNT_ID });
    expect(route.requests).toHaveLength(1);
  });

  it("asks for a new sign-in when no other process saves within 1 second", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    const home = await homeWith(loginFile(accessToken(-HOUR), "refresh-1"));
    const route = await tokenRoute(() => refused("refresh_token_reused"));

    const call = watched(
      codexLogin({ home, originator: ORIGINATOR, tokenURL: route.tokenURL }).current(),
    );
    await untilRead(home, 2);
    await advanceAfterReads(home, WINNER_WAIT_MS - CLOCK_STEP_MS, call.settled);
    const settledBeforeWait = call.settled();
    await advanceAfterReads(home, CLOCK_STEP_MS, call.settled);

    expect(settledBeforeWait).toBe(false);
    expect(call.settled()).toBe(true);
    const failure = await call.outcome;
    expect(failure).toBeInstanceOf(LoginRequired);
    expect(failure instanceof LoginRequired && failure.reason).toContain("already used");
    expect(route.requests).toHaveLength(1);
  });
});
