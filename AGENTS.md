# Agent instructions

`codex-auth` is a Node library that hands a tool its Plan Login (see `GLOSSARY.md`): it reads the login `codex login` saved in a home the tool owns, refreshes it before it lapses, and saves it back. Its first consumer is image-gen.

## Project status

Greenfield with no deployments or users: change code directly. Breaking changes are welcome; no feature flags, shims, or backward compatibility.

## Commands

- `pnpm check`: the merge gate, which CI runs on every pull request, so run it locally only to reproduce a red pipeline. It runs every step, each failed one ending on an `[ELIFECYCLE]` line; the exit code is the verdict, and must be 0 before a merge.
- `pnpm check:fast`: typecheck, lint and the check for cycles between Modules, which the Stop hook runs when an agent finishes with changes.
- `pnpm test <file>`: run one test file.
- `pnpm test --changed`: run only the tests affected by uncommitted changes.

## Coding standards

Follow [CODING_STANDARDS.md](CODING_STANDARDS.md). Tests never reach the network: the token route is a local HTTP server passed as `tokenURL`. The library takes its configuration from its caller, never from `process.env`.

The lint refuses comments other than JSDoc, license headers and the ones a tool reads, listed in `oxlint.config.ts`. Fix with `pnpm fix`: a bare `oxlint --fix` deletes every comment it refuses. A comment that a dependency or platform forces goes under `// oxlint-disable-next-line no-comments/disallowComments -- <reason>`.

A file in `lint/canary/` that carries a disable comment breaks that rule on purpose. When the lint calls the comment unused, the rule has gone silent: bring the rule back and leave the comment.

## Releases

Each user-visible change comes with a Changeset (`pnpm changeset`); a change that releases nothing gets an empty one (`pnpm changeset --empty`), and a breaking one says how to upgrade. Follow the [Conventions](https://github.com/duyquangnvx/workflows#conventions).

## Autonomy

A: The user approves the spec and every merge.

## Agent skills

### Domain docs

Single-context: `GLOSSARY.md` and `docs/adr/` at the repo root. See `docs/agents/domain.md`.

## Verify

- `pnpm test`: runs the library through its Entry point against a local token route and temporary homes.
- `pnpm pack:smoke`: builds, packs the tarball, installs it in a temporary project and imports it; fails when `exports` names a file the tarball lacks or a test ships.
- `bash <(gh api 'repos/duyquangnvx/workflows/contents/scripts/setup-consumer.sh?ref=v1' -H 'Accept: application/vnd.github.raw')`: reports which release setup steps on GitHub and npm are still missing; read-only without `--apply`.
