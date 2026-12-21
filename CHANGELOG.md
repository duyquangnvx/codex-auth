# @duyquangnvx/codex-auth

## 0.2.0

### Minor Changes

- 1f8cecc: A `RefreshFailed` whose token route answered with a non-2xx status now carries `reach.retryAfterMs`, the delay the answer asked for, read from its `retry-after-ms` header (milliseconds) or else its `retry-after` header (seconds, or an HTTP date counted from now). It is left out when neither header is present or parseable, and the unreached and unanswered reaches never have it.
