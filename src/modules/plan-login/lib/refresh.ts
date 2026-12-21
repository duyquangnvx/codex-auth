import { z } from "zod";

import { type AuthFile, assertWritable, readAuth, writeAuth } from "./auth-file.ts";
import { RefreshFailed } from "./errors.ts";
import {
  answerCutOff,
  isReusedRefresh,
  noWinnerSaved,
  parseJsonOrUndefined,
  refusal,
  unanswered,
} from "./refresh-failure.ts";

const CLIENT_ID = "app_EMoamEEZ73f0CkXaXp7hrann";

const REFRESH_WINDOW_MS = 5 * 60 * 1000;

const MS_PER_SECOND = 1000;

const REFRESH_TIMEOUT_MS = 30 * MS_PER_SECOND;

const WINNER_POLL_MS = 50;

const WINNER_POLLS = MS_PER_SECOND / WINNER_POLL_MS;

const refreshedSchema = z.object({
  access_token: z.string(),
  refresh_token: z.string().optional(),
  id_token: z.string().optional(),
});

const jwtClaimsSchema = z.object({ exp: z.number() });

export interface TokenRoute {
  readonly tokenURL: string;
  readonly originator: string;
}

function expiresAt(accessToken: string): number | undefined {
  const payload = accessToken.split(".")[1];
  if (payload === undefined) return undefined;
  const claims = jwtClaimsSchema.safeParse(
    parseJsonOrUndefined(Buffer.from(payload, "base64url").toString()),
  );
  return claims.success ? claims.data.exp * MS_PER_SECOND : undefined;
}

async function send(
  route: TokenRoute,
  refreshToken: string,
  signal: AbortSignal,
): Promise<Response> {
  try {
    return await fetch(route.tokenURL, {
      method: "POST",
      signal,
      headers: { "content-type": "application/json", originator: route.originator },
      body: JSON.stringify({
        client_id: CLIENT_ID,
        grant_type: "refresh_token",
        refresh_token: refreshToken,
      }),
    });
  } catch (error) {
    if (signal.aborted) {
      throw new RefreshFailed(
        { reached: true, answered: false },
        `The token route at ${route.tokenURL} did not answer within ${REFRESH_TIMEOUT_MS / MS_PER_SECOND} seconds.`,
        { cause: error },
      );
    }
    if (!(error instanceof TypeError)) throw error;
    throw unanswered(route.tokenURL, error);
  }
}

export function isAboutToLapse(auth: AuthFile): boolean {
  const expiry = expiresAt(auth.tokens.access_token);
  return expiry !== undefined && expiry <= Date.now() + REFRESH_WINDOW_MS;
}

async function answer(
  route: TokenRoute,
  refreshToken: string,
): Promise<{ readonly status: number; readonly ok: boolean; readonly text: string }> {
  const deadline = new AbortController();
  const timer = setTimeout(() => deadline.abort(), REFRESH_TIMEOUT_MS);
  try {
    const response = await send(route, refreshToken, deadline.signal);
    const text = await response.text().catch((error: unknown) => {
      throw answerCutOff(response.status, error);
    });
    return { status: response.status, ok: response.ok, text };
  } finally {
    clearTimeout(timer);
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function winnersLogin(home: string, spent: string, refusalText: string): Promise<AuthFile> {
  for (let poll = 0; ; poll += 1) {
    const auth = await readAuth(home);
    if (auth.tokens.refresh_token !== spent) return auth;
    if (poll >= WINNER_POLLS) break;
    await sleep(WINNER_POLL_MS);
  }
  throw noWinnerSaved(home, refusalText);
}

/**
 * Spends the login's single-use refresh token and saves what the token route answers with, within
 * 30 seconds; only a save the home would refuse stops it before it is spent. Told the token was
 * already used, it returns the login another process saves within 1 second instead.
 */
export async function refresh(home: string, auth: AuthFile, route: TokenRoute): Promise<AuthFile> {
  await assertWritable(home);
  const response = await answer(route, auth.tokens.refresh_token);
  const { text } = response;
  if (!response.ok) {
    if (isReusedRefresh(text)) return winnersLogin(home, auth.tokens.refresh_token, text);
    throw refusal(home, response.status, text);
  }
  const parsed = refreshedSchema.safeParse(parseJsonOrUndefined(text));
  if (!parsed.success) {
    throw new RefreshFailed(
      { reached: true, answered: true, status: response.status },
      `The token route answered ${response.status} with a body this library does not recognise: ${parsed.error.message}`,
      { cause: parsed.error },
    );
  }
  const refreshed = parsed.data;
  const saved: AuthFile = {
    ...auth,
    tokens: {
      ...auth.tokens,
      access_token: refreshed.access_token,
      ...(refreshed.refresh_token === undefined ? {} : { refresh_token: refreshed.refresh_token }),
      ...(refreshed.id_token === undefined ? {} : { id_token: refreshed.id_token }),
    },
    last_refresh: new Date().toISOString(),
  };
  await writeAuth(home, saved);
  return saved;
}
