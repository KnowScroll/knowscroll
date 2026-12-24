# v2 decision log

Each decision is one file: [`decisions/D-001.md`](decisions/D-001.md), `decisions/D-319.md` and so on. A later addendum to a decision goes in the same file.

The log is append-only. A decision says: date, decision, reason, consequence. When a later one changes an earlier one, it says so; earlier ones are not rewritten. Blueprint = `architecture/02d-greenfield-blueprint.md`. Facts carried from v1 are in `carried-forward-facts.md` (CF-nn).

## Find and read

- One decision, with its addenda: `pnpm issue-context decision D-319`, or open `decisions/D-319.md`.
- By words: `git grep -il "planet formation" -- docs/v2/decisions`.
- The newest ones: `git ls-files docs/v2/decisions | sort -V | tail -5`.

## Add one

1. Run `git fetch origin`. Take the highest number on `origin/dev` and add one. Also look at open pull requests.
2. Create `decisions/D-<number>.md` with at least three digits. Its first line is `## D-<number> · YYYY-MM-DD · Short title`.
3. To add to an old decision, write `## D-<number> · addendum · YYYY-MM-DD · Short title` at the end of its file.

If two branches took the same number, both add the same file, so Git reports a conflict in the second one. That branch renames its file to the next free number, and changes its own references, before it can merge. Never join two different decisions in one file.

`node --test scripts/issue-context/*.test.mjs` checks the names and headings. CI runs it.
