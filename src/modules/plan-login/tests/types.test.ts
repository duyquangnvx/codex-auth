import { describe, expect, expectTypeOf, it } from "vitest";

import { LoginDenied, LoginRequired } from "../index.ts";
import type { CodexAuthFailure, LoginStatus } from "../index.ts";

function describeFailure(failure: CodexAuthFailure): string {
  switch (failure.kind) {
    case "login-required":
      return failure.command;
    case "login-denied":
      return failure.reason;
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
    expectTypeOf<CodexAuthFailure["kind"]>().toEqualTypeOf<"login-required" | "login-denied">();
  });

  it("switches over every kind of failure", () => {
    expect(describeFailure(new LoginDenied("/home", "Cannot read it: EPERM."))).toBe(
      "Cannot read it: EPERM.",
    );
    expect(describeFailure(new LoginRequired("/home", "No login."))).toBe(
      "mkdir -p /home && CODEX_HOME=/home codex login",
    );
  });
});
