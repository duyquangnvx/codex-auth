import { describe, expect, expectTypeOf, it } from "vitest";

import { LoginDenied, LoginRequired, RefreshFailed } from "../index.ts";
import type { CodexAuthFailure, LoginStatus } from "../index.ts";

function describeFailure(failure: CodexAuthFailure): string {
  switch (failure.kind) {
    case "login-required":
      return failure.command;
    case "login-denied":
      return failure.reason;
    case "refresh-failed":
      return failure.answered ? `answered ${failure.status}` : `reached: ${failure.reached}`;
    default: {
      const unhandled: never = failure;
      return unhandled;
    }
  }
}

describe("the public types", () => {
  it("narrows LoginStatus by state", () => {
    expectTypeOf<Extract<LoginStatus, { state: "ready" }>>().not.toHaveProperty("error");
    expectTypeOf<
      Extract<LoginStatus, { state: "missing" }>["error"]
    >().toEqualTypeOf<LoginRequired>();
    expectTypeOf<Extract<LoginStatus, { state: "denied" }>["error"]>().toEqualTypeOf<LoginDenied>();
    expectTypeOf<LoginStatus["path"]>().toEqualTypeOf<string>();
  });

  it("gives every failure a literal kind", () => {
    expectTypeOf<CodexAuthFailure["kind"]>().toEqualTypeOf<
      "login-required" | "login-denied" | "refresh-failed"
    >();
  });

  it("gives an answered RefreshFailed its status, and only an answered one", () => {
    expectTypeOf<Extract<RefreshFailed, { answered: true }>["status"]>().toEqualTypeOf<number>();
    expectTypeOf<
      Extract<RefreshFailed, { answered: false }>["status"]
    >().toEqualTypeOf<undefined>();
    expectTypeOf<Extract<RefreshFailed, { reached: false }>["answered"]>().toEqualTypeOf<false>();
  });

  it("switches over every kind of failure", () => {
    expect(describeFailure(new LoginDenied("/home", "Cannot read it: EPERM."))).toBe(
      "Cannot read it: EPERM.",
    );
    expect(describeFailure(new LoginRequired("/home", "No login."))).toBe(
      "mkdir -p /home && CODEX_HOME=/home codex login",
    );
    expect(
      describeFailure(new RefreshFailed({ reached: true, answered: true, status: 503 }, "503")),
    ).toBe("answered 503");
  });
});
