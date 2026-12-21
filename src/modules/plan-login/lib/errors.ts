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
