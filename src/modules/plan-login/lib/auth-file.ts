import { randomUUID } from "node:crypto";
import { readFile, rename, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";

import { z } from "zod";

import { LoginDenied, LoginRequired } from "./errors.ts";
import { jsonText } from "./json.ts";

const OWNER_READ_WRITE = 0o600;

const DENIED_CODES: ReadonlySet<string> = new Set(["EPERM", "EACCES", "EROFS"]);

const systemErrorSchema = z.object({ code: z.string() });

export interface AuthFile {
  readonly tokens: {
    readonly access_token: string;
    readonly refresh_token: string;
    readonly account_id: string;
    readonly [field: string]: unknown;
  };
  readonly [field: string]: unknown;
}

const authFileSchema: z.ZodType<AuthFile> = z.looseObject({
  tokens: z.looseObject({
    access_token: z.string(),
    refresh_token: z.string(),
    account_id: z.string(),
  }),
});

export function authPath(home: string): string {
  return join(home, "auth.json");
}

function denied(home: string, action: string, error: unknown): LoginDenied | undefined {
  const parsed = systemErrorSchema.safeParse(error);
  if (!parsed.success || !DENIED_CODES.has(parsed.data.code)) return undefined;
  return new LoginDenied(home, `${action}: ${parsed.data.code}.`, { cause: error });
}

export async function readAuth(home: string): Promise<AuthFile> {
  const file = authPath(home);
  const text = await readFile(file, "utf8").catch((error: unknown) => {
    throw (
      denied(home, `Cannot read ${file}`, error) ??
      new LoginRequired(home, `No login at ${file}.`, { cause: error })
    );
  });
  const json = jsonText.safeParse(text);
  if (!json.success) {
    throw new LoginRequired(home, `${file} is not JSON.`, { cause: json.error });
  }
  const parsed = authFileSchema.safeParse(json.data);
  if (!parsed.success) {
    throw new LoginRequired(home, `${file} holds no ChatGPT tokens.`, { cause: parsed.error });
  }
  return parsed.data;
}

export async function writeAuth(home: string, auth: AuthFile): Promise<void> {
  const file = authPath(home);
  const temp = `${file}.${randomUUID()}.tmp`;
  try {
    await writeFile(temp, JSON.stringify(auth, null, 2), { flag: "wx", mode: OWNER_READ_WRITE });
    await rename(temp, file);
  } catch (error) {
    await rm(temp, { force: true });
    throw denied(home, `Cannot write in ${home}`, error) ?? error;
  }
}

export async function assertWritable(home: string): Promise<void> {
  const probe = `${authPath(home)}.${randomUUID()}.probe`;
  try {
    await writeFile(probe, "", { flag: "wx", mode: OWNER_READ_WRITE });
  } catch (error) {
    throw denied(home, `Cannot write in ${home}`, error) ?? error;
  }
  await rm(probe);
}
