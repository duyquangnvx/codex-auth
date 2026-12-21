import { describe, expect, expectTypeOf, it } from "vitest";

import { LoginDenied, LoginRequired, RefreshFailed } from "../index.ts";
import type { CodexAuthFailure, LoginStatus, RefreshReach } from "../index.ts";

function describeFailure(failure: CodexAuthFailure): string {
  switch (failure.kind) {
    case "login-required":
      return failure.command;
    case "login-denied":
      return failure.reason;
    case "refresh-failed":
      if (!failure.reach.reached) return "unreached";
      return failure.reach.answered ? `answered ${failure.reach.status}` : "unanswered";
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
    expectTypeOf<RefreshFailed["reach"]>().toEqualTypeOf<RefreshReach>();
    expectTypeOf<Extract<RefreshReach, { answered: true }>["status"]>().toEqualTypeOf<number>();
    expectTypeOf<Extract<RefreshReach, { answered: false }>>().not.toHaveProperty("status");
    expectTypeOf<Extract<RefreshReach, { reached: false }>>().not.toHaveProperty("answered");
    expectTypeOf<RefreshReach>().not.toHaveProperty("status");
  });

  it("gives only an answered RefreshFailed an optional retry delay", () => {
    expectTypeOf<Extract<RefreshReach, { answered: true }>["retryAfterMs"]>().toEqualTypeOf<
      number | undefined
    >();
    expectTypeOf<Extract<RefreshReach, { answered: false }>>().not.toHaveProperty("retryAfterMs");
    expectTypeOf<Extract<RefreshReach, { reached: false }>>().not.toHaveProperty("retryAfterMs");
    expectTypeOf<RefreshReach>().not.toHaveProperty("retryAfterMs");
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
    expect(describeFailure(new RefreshFailed({ reached: true, answered: false }, "late"))).toBe(
      "unanswered",
    );
    expect(describeFailure(new RefreshFailed({ reached: false }, "refused"))).toBe("unreached");
  });
});
