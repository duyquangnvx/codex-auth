import { mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

export const ACCESS_TOKEN = "access-token-1";
export const ACCOUNT_ID = "account-1";
export const ORIGINATOR = "codex-auth-tests";

export const MODES_APPLY: boolean = process.platform !== "win32" && process.getuid?.() !== 0;

const authFile = {
  OPENAI_API_KEY: null,
  tokens: {
    id_token: "id-token-1",
    access_token: ACCESS_TOKEN,
    refresh_token: "refresh-token-1",
    account_id: ACCOUNT_ID,
  },
  last_refresh: "2026-09-29T00:00:00Z",
};

export async function emptyHome(): Promise<string> {
  return mkdtemp(join(tmpdir(), "plan-login-"));
}

export async function homeHolding(contents: string): Promise<string> {
  const home = await emptyHome();
  await writeFile(join(home, "auth.json"), contents);
  return home;
}

export async function loggedInHome(): Promise<string> {
  return homeHolding(JSON.stringify(authFile));
}

export const HOUR = 60 * 60;
export const MINUTE = 60;

const MS_PER_SECOND = 1000;

function base64url(json: unknown): string {
  return Buffer.from(JSON.stringify(json)).toString("base64url");
}

/** An access token shaped like OpenAI's: an unsigned JWT whose `exp` is `secondsFromNow` away. */
export function accessToken(secondsFromNow: number, label = "access"): string {
  const exp = Math.floor(Date.now() / MS_PER_SECOND) + secondsFromNow;
  return `${base64url({ alg: "none" })}.${base64url({ exp, label })}.signature`;
}

/** An `auth.json` as `codex login` writes it, holding these tokens. */
export function loginFile(access: string, refresh = "refresh-1"): Record<string, unknown> {
  return {
    ...authFile,
    tokens: { ...authFile.tokens, access_token: access, refresh_token: refresh },
  };
}

export async function homeWith(auth: Record<string, unknown>): Promise<string> {
  return homeHolding(JSON.stringify(auth));
}

export async function stored(home: string): Promise<unknown> {
  const text = await readFile(join(home, "auth.json"), "utf8");
  return JSON.parse(text);
}
