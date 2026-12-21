import { mkdtemp, writeFile } from "node:fs/promises";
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
