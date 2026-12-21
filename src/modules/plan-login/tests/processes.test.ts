import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";
import { z } from "zod";

import { ACCOUNT_ID, HOUR, accessToken, homeWith, loginFile, stored } from "./homes.ts";
import { type TokenReply, refused, tokenRoute } from "./token-route.ts";

const CURRENT_PROCESS = fileURLToPath(new URL("current-process.ts", import.meta.url));

interface Run {
  readonly output: Promise<{
    readonly code: number | null;
    readonly stdout: string;
    readonly stderr: string;
  }>;
}

function currentInProcess(home: string, tokenURL: string): Run {
  const child = spawn(process.execPath, [CURRENT_PROCESS, home, tokenURL]);
  let stdout = "";
  let stderr = "";
  child.stdout.on("data", (chunk: Buffer) => {
    stdout += chunk.toString();
  });
  child.stderr.on("data", (chunk: Buffer) => {
    stderr += chunk.toString();
  });
  return {
    output: new Promise((resolve, reject) => {
      child.on("error", reject);
      child.on("close", (code) => resolve({ code, stdout, stderr }));
    }),
  };
}

const PROCESS_TEST_TIMEOUT_MS = 30_000;

const refreshBodySchema = z.object({ refresh_token: z.string() });

describe("refreshes that race across processes", () => {
  it(
    "leaves two processes refreshing one stale login with valid tokens and one refresh token spent",
    async () => {
      const fresh = accessToken(HOUR, "fresh");
      const home = await homeWith(loginFile(accessToken(-HOUR), "refresh-1"));
      const secondAsked = Promise.withResolvers<void>();
      const firstDone = Promise.withResolvers<void>();
      const spent = new Set<string>();
      const route = await tokenRoute(async (body): Promise<TokenReply> => {
        const token = refreshBodySchema.parse(body).refresh_token;
        if (!spent.has(token)) {
          spent.add(token);
          await secondAsked.promise;
          return { body: { access_token: fresh, refresh_token: "refresh-2" } };
        }
        secondAsked.resolve();
        await firstDone.promise;
        return refused("refresh_token_reused");
      });

      const runs = [currentInProcess(home, route.tokenURL), currentInProcess(home, route.tokenURL)];
      void Promise.race(runs.map((run) => run.output)).then(() => firstDone.resolve());
      const outputs = await Promise.all(runs.map((run) => run.output));

      expect(outputs.map(({ code, stderr }) => ({ code, stderr }))).toEqual([
        { code: 0, stderr: "" },
        { code: 0, stderr: "" },
      ]);
      const expected = { accessToken: fresh, accountId: ACCOUNT_ID };
      expect(outputs.map(({ stdout }) => JSON.parse(stdout) as unknown)).toEqual([
        expected,
        expected,
      ]);
      expect(route.requests.map((request) => request.body)).toEqual([
        expect.objectContaining({ refresh_token: "refresh-1" }),
        expect.objectContaining({ refresh_token: "refresh-1" }),
      ]);
      expect(await stored(home)).toMatchObject({
        tokens: { access_token: fresh, refresh_token: "refresh-2" },
      });
    },
    PROCESS_TEST_TIMEOUT_MS,
  );
});
