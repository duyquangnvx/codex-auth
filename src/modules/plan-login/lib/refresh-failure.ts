import { z } from "zod";

import { LoginRequired, RefreshFailed } from "./errors.ts";

const MAX_ANSWER_CHARS = 500;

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

export function parseJsonOrUndefined(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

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

/** Only a failure proven to come before the connection opened left the refresh token unspent. */
export function unanswered(tokenURL: string, error: unknown): RefreshFailed {
  const code = networkCode(error);
  if (code !== undefined && BEFORE_CONNECTION.has(code)) {
    return new RefreshFailed(
      { reached: false, answered: false },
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

export function answerCutOff(status: number, error: unknown): RefreshFailed {
  return new RefreshFailed(
    { reached: true, answered: true, status },
    `The token route's ${status} answer was cut off.`,
    { cause: error },
  );
}

function refusalCode(text: string): string | undefined {
  const parsed = refusalSchema.safeParse(parseJsonOrUndefined(text));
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
export function refusal(home: string, status: number, text: string): LoginRequired | RefreshFailed {
  const answer = text.slice(0, MAX_ANSWER_CHARS);
  const code = refusalCode(text);
  const dead =
    status === UNAUTHORIZED ||
    (status === BAD_REQUEST && code === "invalid_grant") ||
    (code !== undefined && DEAD_LOGIN_CODES.has(code));
  if (dead) return new LoginRequired(home, `The login could no longer be refreshed: ${answer}.`);
  return new RefreshFailed(
    { reached: true, answered: true, status },
    `The token route answered ${status}: ${answer}`,
  );
}
