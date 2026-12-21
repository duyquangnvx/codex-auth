import { z } from "zod";

import { LoginRequired, RefreshFailed, type RefreshReach } from "./errors.ts";
import { jsonText } from "./json.ts";

const MAX_ANSWER_CHARS = 500;

const MS_PER_SECOND = 1000;

const UNAUTHORIZED = 401;
const BAD_REQUEST = 400;

const BEFORE_CONNECTION: ReadonlySet<string> = new Set([
  "ECONNREFUSED",
  "ENETUNREACH",
  "EHOSTUNREACH",
  "ENOTFOUND",
  "EAI_AGAIN",
  "UND_ERR_CONNECT_TIMEOUT",
  "ERR_TLS_CERT_ALTNAME_INVALID",
  "CERT_HAS_EXPIRED",
  "CERT_NOT_YET_VALID",
  "DEPTH_ZERO_SELF_SIGNED_CERT",
  "SELF_SIGNED_CERT_IN_CHAIN",
  "UNABLE_TO_GET_ISSUER_CERT_LOCALLY",
  "UNABLE_TO_VERIFY_LEAF_SIGNATURE",
]);

const DEAD_LOGIN_CODES: ReadonlySet<string> = new Set([
  "refresh_token_expired",
  "refresh_token_invalidated",
]);

const refusalSchema = z.union([
  z.object({ error: z.string() }).transform((body) => body.error),
  z.object({ error: z.object({ code: z.string() }) }).transform((body) => body.error.code),
  z.object({ code: z.string() }).transform((body) => body.code),
]);

function networkCode(error: unknown): string | undefined {
  const seen = new Set<unknown>();
  let current = error;
  while (current instanceof Error && !seen.has(current)) {
    seen.add(current);
    if ("code" in current && typeof current.code === "string") return current.code;
    current = current.cause;
  }
  return undefined;
}

function count(text: string): number | undefined {
  const number = Number(text);
  return Number.isFinite(number) && number >= 0 ? number : undefined;
}

function retryAfterMs(headers: Headers): number | undefined {
  const msText = headers.get("retry-after-ms")?.trim() ?? "";
  const ms = msText === "" ? undefined : count(msText);
  if (ms !== undefined) return ms;
  const retryAfter = headers.get("retry-after")?.trim() ?? "";
  if (retryAfter === "") return undefined;
  if (!Number.isNaN(Number(retryAfter))) {
    const delaySeconds = count(retryAfter);
    return delaySeconds === undefined ? undefined : delaySeconds * MS_PER_SECOND;
  }
  const at = Date.parse(retryAfter);
  return Number.isNaN(at) ? undefined : Math.max(0, at - Date.now());
}

function answeredReach(status: number, headers: Headers): RefreshReach {
  const wait = retryAfterMs(headers);
  return {
    reached: true,
    answered: true,
    status,
    ...(wait === undefined ? {} : { retryAfterMs: wait }),
  };
}

function seconds(ms: number): string {
  return `${ms / MS_PER_SECOND} seconds`;
}

/**
 * The token route gave no answer, `timedOutAfterMs` being set when the deadline cut it short. Only a
 * failure proven to come before the connection opened left the refresh token unspent.
 */
export function unanswered(
  tokenURL: string,
  error: unknown,
  timedOutAfterMs: number | undefined,
): RefreshFailed {
  if (timedOutAfterMs !== undefined) {
    return new RefreshFailed(
      { reached: true, answered: false },
      `The token route at ${tokenURL} did not answer within ${seconds(timedOutAfterMs)}.`,
      { cause: error },
    );
  }
  const code = networkCode(error);
  if (code !== undefined && BEFORE_CONNECTION.has(code)) {
    return new RefreshFailed(
      { reached: false },
      `The token route at ${tokenURL} could not be reached: ${code}.`,
      { cause: error },
    );
  }
  return new RefreshFailed(
    { reached: true, answered: false },
    `The token route at ${tokenURL} gave no answer${code === undefined ? "" : `: ${code}`}.`,
    { cause: error },
  );
}

/** Once a 2xx answer has spent the refresh token, a failure to save its tokens loses the login. */
export function notKept(home: string, detail: string, error: unknown): LoginRequired {
  return new LoginRequired(
    home,
    `The login's refresh token was spent and the new tokens could not be kept: ${detail}.`,
    { cause: error },
  );
}

export function notSaved(home: string, error: unknown): LoginRequired {
  const detail = error instanceof Error ? error.message.replace(/\.$/u, "") : "unknown error";
  return notKept(home, `the save failed: ${detail}`, error);
}

/** The answer's body broke off, `timedOutAfterMs` being set when the deadline cut it short. */
export function bodyLost(
  home: string,
  answer: { readonly status: number; readonly ok: boolean; readonly headers: Headers },
  error: unknown,
  timedOutAfterMs: number | undefined,
): LoginRequired | RefreshFailed {
  const { status } = answer;
  const lost =
    timedOutAfterMs === undefined
      ? "was cut off"
      : `did not finish within ${seconds(timedOutAfterMs)}`;
  if (answer.ok) return notKept(home, `the token route's ${status} answer ${lost}`, error);
  const reach: RefreshReach =
    timedOutAfterMs === undefined
      ? answeredReach(status, answer.headers)
      : { reached: true, answered: false };
  return new RefreshFailed(reach, `The token route's ${status} answer ${lost}.`, { cause: error });
}

function refusalCode(text: string): string | undefined {
  const parsed = jsonText.pipe(refusalSchema).safeParse(text);
  return parsed.success ? parsed.data.toLowerCase() : undefined;
}

export function isReusedRefresh(text: string): boolean {
  return refusalCode(text) === "refresh_token_reused";
}

export function noWinnerSaved(home: string, text: string): LoginRequired {
  return new LoginRequired(
    home,
    `The login's refresh token was already used, and no newer login was saved: ${text.slice(0, MAX_ANSWER_CHARS)}.`,
  );
}

/** Codex's split: only an answer that condemns the refresh token asks for a new sign-in. */
export function refusal(
  home: string,
  answer: { readonly status: number; readonly headers: Headers; readonly text: string },
): LoginRequired | RefreshFailed {
  const { status, text } = answer;
  const shown = text.slice(0, MAX_ANSWER_CHARS);
  const code = refusalCode(text);
  const dead =
    status === UNAUTHORIZED ||
    (status === BAD_REQUEST && code === "invalid_grant") ||
    (code !== undefined && DEAD_LOGIN_CODES.has(code));
  if (dead) return new LoginRequired(home, `The login could no longer be refreshed: ${shown}.`);
  return new RefreshFailed(
    answeredReach(status, answer.headers),
    `The token route answered ${status}: ${shown}`,
  );
}
