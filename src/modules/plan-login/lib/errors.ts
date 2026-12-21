const SHELL_SAFE = /^[\w@%+=:,./-]+$/u;

function shellWord(text: string): string {
  return SHELL_SAFE.test(text) ? text : `'${text.replaceAll("'", `'\\''`)}'`;
}

/** The base of every failure this library throws; narrow a caught one by `kind`. */
export abstract class CodexAuthError extends Error {
  abstract readonly kind: string;
}

/** The home holds no usable Plan Login; only a new sign-in, `command`, fixes it. */
export class LoginRequired extends CodexAuthError {
  readonly kind = "login-required";
  readonly home: string;
  readonly reason: string;
  readonly command: string;

  constructor(home: string, reason: string, options?: ErrorOptions) {
    const command = `mkdir -p ${shellWord(home)} && CODEX_HOME=${shellWord(home)} codex login`;
    super(`${reason} Sign in once with: ${command}`, options);
    this.name = "LoginRequired";
    this.home = home;
    this.reason = reason;
    this.command = command;
  }
}

/** The file system or a sandbox refused to read or write the home: a permission to grant, not a missing login. */
export class LoginDenied extends CodexAuthError {
  readonly kind = "login-denied";
  readonly home: string;
  readonly reason: string;

  constructor(home: string, reason: string, options?: ErrorOptions) {
    super(reason, options);
    this.name = "LoginDenied";
    this.home = home;
    this.reason = reason;
  }
}

/**
 * How far a failed refresh got. `reached: false` is safe to retry; `reached` without `answered` must not
 * be resent, as the refresh token may already be spent; an answer always has its HTTP `status`.
 */
export type RefreshReach =
  | { readonly reached: false; readonly answered: false; readonly status?: undefined }
  | { readonly reached: true; readonly answered: false; readonly status?: undefined }
  | { readonly reached: true; readonly answered: true; readonly status: number };

class RefreshFailure extends CodexAuthError {
  readonly kind = "refresh-failed";
  readonly reached: boolean;
  readonly answered: boolean;
  readonly status: number | undefined;

  constructor(reach: RefreshReach, message: string, options?: ErrorOptions) {
    super(message, options);
    this.name = "RefreshFailed";
    this.reached = reach.reached;
    this.answered = reach.answered;
    this.status = reach.status;
  }
}

/** The token route failed in a way a later refresh may get past; narrow by `reached` and `answered`. */
export type RefreshFailed = RefreshFailure & RefreshReach;

type RefreshFailedConstructor = new (
  reach: RefreshReach,
  message: string,
  options?: ErrorOptions,
) => RefreshFailed;

/** Constructs a `RefreshFailed`, whose `reached`, `answered` and `status` are copied from `reach`. */
export const RefreshFailed: RefreshFailedConstructor =
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- A class has one instance type, never a union; the constructor copies every field from a RefreshReach.
  RefreshFailure as RefreshFailedConstructor;
