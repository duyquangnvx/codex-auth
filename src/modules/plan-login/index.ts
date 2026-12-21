import { resolve } from "node:path";

import { assertWritable, authPath, readAuth } from "./lib/auth-file.ts";
import { LoginDenied, LoginRequired } from "./lib/errors.ts";

export { CodexAuthError, LoginDenied, LoginRequired } from "./lib/errors.ts";

/** Every failure this library throws, told apart by `kind`. */
export type CodexAuthFailure = LoginRequired | LoginDenied;

/**
 * `home` is the directory `codex login` saved the Plan Login in, owned by the calling tool alone;
 * `originator` is the calling tool's name, sent to the token route.
 */
export interface PlanLoginOptions {
  readonly home: string;
  readonly originator: string;
}

export interface Login {
  readonly accessToken: string;
  readonly accountId: string;
}

/** Whether the home holds a usable Plan Login, and the error a read would throw when it does not. */
export type LoginStatus = { readonly path: string } & (
  | { readonly state: "ready" }
  | { readonly state: "missing"; readonly error: LoginRequired }
  | { readonly state: "denied"; readonly error: LoginDenied }
);

/** `checkSave` also checks that the home takes the save a refresh ends with. */
export interface StatusOptions {
  readonly checkSave?: boolean;
}

/**
 * `current` returns the Plan Login's tokens, or throws `LoginRequired` or `LoginDenied` when the home
 * holds none it can use. `status` reads the Plan Login without refreshing it or calling the network,
 * so a lapsed access token is not a fault.
 */
export interface PlanLogin {
  current(signal?: AbortSignal): Promise<Login>;
  status(options?: StatusOptions): Promise<LoginStatus>;
}

/** The Plan Login saved in `home`. */
export function planLogin(options: PlanLoginOptions): PlanLogin {
  const home = resolve(options.home);
  const path = authPath(home);
  return {
    async current(signal) {
      signal?.throwIfAborted();
      const auth = await readAuth(home);
      return { accessToken: auth.tokens.access_token, accountId: auth.tokens.account_id };
    },
    async status({ checkSave = false } = {}) {
      try {
        await readAuth(home);
        if (checkSave) await assertWritable(home);
        return { path, state: "ready" };
      } catch (error) {
        if (error instanceof LoginRequired) return { path, state: "missing", error };
        if (error instanceof LoginDenied) return { path, state: "denied", error };
        throw error;
      }
    },
  };
}

/**
 * Spawn `argv` with `env` added to the environment, after creating the home with `mkdirMode` when it
 * does not exist yet.
 */
export interface LoginCommand {
  readonly argv: readonly ["codex", "login"];
  readonly env: { readonly CODEX_HOME: string };
  readonly mkdirMode: number;
}

const OWNER_ONLY = 0o700;

/** The command that creates the Plan Login in `home`, for the caller to spawn its own way. */
export function loginCommand(home: string): LoginCommand {
  return { argv: ["codex", "login"], env: { CODEX_HOME: resolve(home) }, mkdirMode: OWNER_ONLY };
}
