import { z } from "zod";

import { type AuthFile, assertWritable, readAuth, writeAuth } from "./auth-file.ts";
import { jsonText } from "./json.ts";
import {
  bodyLost,
  isReusedRefresh,
  noWinnerSaved,
  notKept,
  notSaved,
  refusal,
  unanswered,
} from "./refresh-failure.ts";

const CLIENT_ID = "app_EMoamEEZ73f0CkXaXp7hrann";

const MS_PER_SECOND = 1000;

/** How long before its `exp` an access token is refreshed. */
export const REFRESH_WINDOW_MS: number = 5 * 60 * MS_PER_SECOND;

/** How long a refresh waits for the token route's whole answer, body included. */
export const REFRESH_TIMEOUT_MS: number = 30 * MS_PER_SECOND;

/** How long a refresh told its token was already used waits for another process's save. */
export const WINNER_WAIT_MS: number = 1000;

const WINNER_POLL_MS = 50;

const WINNER_POLLS = WINNER_WAIT_MS / WINNER_POLL_MS;

const refreshedSchema = jsonText.pipe(
  z.object({
    access_token: z.string(),
    refresh_token: z.string().optional(),
    id_token: z.string().optional(),
  }),
);

const jwtClaimsSchema = jsonText.pipe(z.object({ exp: z.number() }));

export interface TokenRoute {
  readonly tokenURL: string;
  readonly originator: string;
}

interface Answer {
  readonly status: number;
  readonly ok: boolean;
  readonly headers: Headers;
  readonly text: string;
}

function expiresAt(accessToken: string): number | undefined {
  const payload = accessToken.split(".")[1];
  if (payload === undefined) return undefined;
  const claims = jwtClaimsSchema.safeParse(Buffer.from(payload, "base64url").toString());
  return claims.success ? claims.data.exp * MS_PER_SECOND : undefined;
}

export function isAboutToLapse(auth: AuthFile): boolean {
  const expiry = expiresAt(auth.tokens.access_token);
  return expiry !== undefined && expiry <= Date.now() + REFRESH_WINDOW_MS;
}

async function answer(home: string, route: TokenRoute, refreshToken: string): Promise<Answer> {
  const deadline = new AbortController();
  const timer = setTimeout(() => deadline.abort(), REFRESH_TIMEOUT_MS);
  const timedOutAfterMs = (): number | undefined =>
    deadline.signal.aborted ? REFRESH_TIMEOUT_MS : undefined;
  try {
    const response = await fetch(route.tokenURL, {
      method: "POST",
      signal: deadline.signal,
      headers: { "content-type": "application/json", originator: route.originator },
      body: JSON.stringify({
        client_id: CLIENT_ID,
        grant_type: "refresh_token",
        refresh_token: refreshToken,
      }),
    }).catch((error: unknown) => {
      if (!deadline.signal.aborted && !(error instanceof TypeError)) throw error;
      throw unanswered(route.tokenURL, error, timedOutAfterMs());
    });
    const text = await response.text().catch((error: unknown) => {
      throw bodyLost(home, response, error, timedOutAfterMs());
    });
    return { status: response.status, ok: response.ok, headers: response.headers, text };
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

function refreshedLogin(home: string, auth: AuthFile, response: Answer): AuthFile {
  const parsed = refreshedSchema.safeParse(response.text);
  if (!parsed.success) {
    throw notKept(
      home,
      `the token route answered ${response.status} with a body this library does not recognise: ${parsed.error.message}`,
      parsed.error,
    );
  }
  const refreshed = parsed.data;
  return {
    ...auth,
    tokens: {
      ...auth.tokens,
      access_token: refreshed.access_token,
      ...(refreshed.refresh_token === undefined ? {} : { refresh_token: refreshed.refresh_token }),
      ...(refreshed.id_token === undefined ? {} : { id_token: refreshed.id_token }),
    },
    last_refresh: new Date().toISOString(),
  };
}

/**
 * Spends the login's single-use refresh token and saves what the token route answers with; only a
 * save the home would refuse stops it before it is spent, and once a 2xx answer has spent it, every
 * failure is a `LoginRequired`. Told the token was already used, it returns the login another
 * process saves within `WINNER_WAIT_MS` instead.
 */
export async function refresh(home: string, auth: AuthFile, route: TokenRoute): Promise<AuthFile> {
  await assertWritable(home);
  const response = await answer(home, route, auth.tokens.refresh_token);
  if (!response.ok) {
    if (isReusedRefresh(response.text)) {
      return winnersLogin(home, auth.tokens.refresh_token, response.text);
    }
    throw refusal(home, response);
  }
  const saved = refreshedLogin(home, auth, response);
  await writeAuth(home, saved).catch((error: unknown) => {
    throw notSaved(home, error);
  });
  return saved;
}
