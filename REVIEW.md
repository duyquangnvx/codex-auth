# Review instructions

Failure in this repo means a user's Plan Login is lost or leaked: a refresh token is spent and the new tokens are not saved, so the user must sign in again, or tokens are logged, written readable by others, or sent anywhere but the token route. A finding that can cause it is always Important.

- A claim about behavior needs a file and a line as evidence.
- When a bug is one case of a pattern, say so and list the other cases, so every one gets fixed.
- When the refresh changes, check that every path that spends the refresh token ends in a save or in an error that says the login must be renewed, and that a caller's abort never cuts a refresh short.
- When the save changes, check that it stays a temp file plus rename with mode 0600 and keeps fields of `auth.json` the library does not know.
- Skip lockfiles, generated code, and anything the repo's check command already checks.
- Style and naming are Nits: report at most five, and they never block a merge.
