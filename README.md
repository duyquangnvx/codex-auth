# codex-auth

A Node library that gives a tool its own ChatGPT plan login for the Codex routes: it reads the login `codex login` saved in a home the tool owns, refreshes the access token before it lapses, and saves the refreshed tokens back, safely across overlapping calls and parallel processes.

```sh
pnpm add @duyquangnvx/codex-auth
```

## Develop

Needs Node 26 (22.12 or newer works with a warning) and pnpm.

```sh
pnpm install
pnpm check   # format, typecheck, lint, Module cycles, unused code, tests, pack smoke test
```
