# Contributor workflow

Use the relevant section when opening a branch, preparing a review, using providers or promoting a phase. The root working agreement links here. On Windows, use a dedicated local worktree directory and set $env:KS_DEV_ROOT in PowerShell to the absolute path of your development-data directory. On macOS, export KS_DEV_ROOT="/Volumes/Mrigesh SSD/knowscroll-dev/v2". The pnpm store is under that root. Run the same pnpm commands from the issue worktree on either machine.

## How we work

The goal is working product that follows the blueprint, in code a senior engineer would be glad to maintain. Process exists to serve that goal and is kept small.

1. **Issue first.** Every change belongs to a GitHub issue: a phase issue (#229–#250) or a child of one, or a follow-up under the active tracker. Its brief names the goal, the blueprint sections, the design artboards, the modules touched and what a user can do when it is done.
2. **One vertical slice per branch.** Branch `claude/<issue>-<purpose>` from freshly fetched `origin/dev`, in its own worktree under `/Volumes/Mrigesh SSD/knowscroll-worktrees/`. A slice runs from contract to SQL, use case, HTTP or worker wiring, client-core and screen, so it ends in something a person can use. Contracts and their consumers may land in the same PR. Keep a PR reviewable (roughly under 2,500 changed lines of non-test code); split by slice, never by layer.
3. **Build and test locally.** Typecheck, lint, unit tests and integration tests against a disposable PostgreSQL on the SSD (`/Volumes/Mrigesh SSD/knowscroll-dev/v2/tmp/`). A change to recommendation, planet formation or new-content demand also runs the [algorithm simulation lab](../../../tests/integration/simulation/README.md) (`pnpm --filter @knowscroll/integration-tests test:simulation`), which hosted CI runs on every pull request; a slice that fixes a known failure deletes its entry there. For UI work, run the app and use it at phone and desktop widths, comparing against the applicable v3 or v2.1 artboard. Run real provider calls when the slice needs them (see Providers and money).
4. **One review.** A reviewer with fresh context reads the diff against the blueprint sections and this file, and reports blocking findings only: correctness, blueprint conformance, privacy, reliability boundaries, code quality bar. Fix them; re-review only what changed. No multi-round "closure" reviews.
5. **Merge on green.** Set the PR base explicitly with `gh pr create --base dev`. Wait for the required checks on the current head with `node scripts/wait/cli.mjs <pull request> --head "$(git rev-parse HEAD)" --until green` in the background, not with a loop of your own ([how it ends](../../../scripts/README.md#choose-the-operation)). Squash-merge when it is green and the review has no open blocking finding. Never weaken an assertion, skip a check or hide a failing case to get green.
6. **Verify the dev deployment.** Merging the PR starts the dev push checks and deploy workflow. Wait for deployment and compare the commit in `https://app.dev.knowscroll.space/health` with the merged dev revision. Exercise changed product journeys with disposable accounts. D-394 retires the integration promotion and back-merge.
7. **Report plainly.** At the end of each phase, update `docs/STATUS.md` and the status table in the active tracker, and comment on the active tracker with what the owner can try on dev now. Evidence is a link: a PR, an Actions run, a screenshot path or a dev URL.

**Not part of the process:** hashing CI logs or artifacts, receipts or manifests as acceptance, reservation and launch packets for model calls, per-call ledgers outside the product's own attempt ledger, "stop at first failure" on generation, review rounds about earlier reviews, and checkpoint essays. Long dense prose in issues, PRs or docs is a defect: write short sentences a newcomer can follow.

## Code and documentation quality

Write maintainable code as a senior developer would:

- Clear names that describe intent. No single-letter names outside tiny lambdas.
- Cohesive functions and small, purposeful classes. A function that grows past ~60 lines is a signal to extract named steps.
- Explicit inputs, dependencies and typed outcomes.
- Pure rules separated from orchestration and adapters (`domain/`, `application/`, `adapters/` in each module; cross-module access only through `public.ts`).
- Appropriate patterns with visible control flow.
- No speculative abstraction framework or generic "manager" classes.
- No hidden database or network effects.
- No untracked durable background promises.
- Defend at trust boundaries (HTTP input, model output, provider responses); do not re-validate values the same process just built and checked.

TSDoc on public operations and important contracts covers purpose, inputs, outputs, authority, side effects, failure/retry behaviour and relevant invariants. Comments explain why something non-obvious exists; they do not narrate the code, the issue history, reviews or run IDs.

Every package and backend module has a README covering purpose and ownership, public entry points and dependency direction, how it takes part in a real journey, configuration and runtime responsibilities, CI verification, important failure and recovery behaviour, and links to related contracts and decisions. Backend module READMEs also name their tables, use cases, jobs, notices, lock order and erasure ownership. Organise READMEs by behaviour, not by issue number, and mark each capability as planned, implemented or runtime-verified.

## Instructions for coding agents

Rules live in `AGENTS.md`: the root one, and a short one in each busy folder. Keep each one short.

- Codex reads the files from the repository root down to the folder it starts in. Started at the root, it reads a folder's file only when told to, so the root file tells it.
- Claude Code reads the `CLAUDE.md` beside each file, whose only line is `@AGENTS.md`. When you add an `AGENTS.md`, add that `CLAUDE.md` too.
- Gemini CLI reads the name set in `.gemini/settings.json`, and a folder's file when it opens a file there.

## Git hooks

`pnpm install` sets `core.hooksPath` to `.githooks` (not in CI, and not over hooks or a `core.hooksPath` you already have).

- `pre-push` refuses any update of `main` and any push that is not a fast-forward. Only `scripts/promote.sh live`, run by hand in a terminal, may move `main`.
- `pre-commit` looks at staged files only: obvious secrets and env files, then format and lint. It changes nothing. A file it cannot check is refused; it lets a commit pass unchecked only when Node or a dependency is not installed. Full checks stay in CI.
- A branch older than these hooks has no `.githooks` folder, so it has no hooks until it merges `dev`.
- Test them with `node --test .githooks/hooks.test.mjs .githooks/staged-tools.test.mjs`.

## Fixed waits in tests

`node scripts/fixed-waits.mjs` counts `waitForTimeout` calls and sleeps in tests. Each file must have exactly its number in `scripts/fixed-waits.json`, and the number only goes down. Wait for the condition instead. After you remove waits, run it with `--write` and commit the lower number.

## Providers and money

- **MiniMax:** use it as much as the work needs until the token plan's 5-hour window limit is reached; then continue with other work and resume after the window resets. Scroll writing uses `MiniMax-M3.1-Flash`; check the response's `model` field, because unknown model names are silently served by another model (D-031). Calls run only in workers or operator commands, never in the client, an HTTP handler or a database transaction.
- **Reels (cutroom-v2):** cutroom-v2 is ours and is changed through its own repository (D-459). It writes on MiniMax-M3 with the shared key, inside the same token plan as Scroll production (D-461), and voices and scores through OpenRouter only (D-462, D-463). Spend: at most four cuts a job and no dollar cap; log every real job's cost in #906 (D-464). The old Cutroom and fal path (D-030's 400¢, CF-60) applies only to Reels made before; it is removed by D-469.
- Never fabricate provider output, generated content, social participation, world formation or runtime evidence. Fixtures are labelled and live only in tests.

## Environments and safety

- Never update `main` and never deploy production; only the owner or XZNON promote to live. The agent acts as the owner's GitHub account (`Legend101Zz`), so this rests on discipline plus two local guards: the `pre-push` hook (every tool, in checkouts that have it) and `.claude/hooks/refuse-main-update.mjs` (Claude sessions started inside a checkout). A main-targeted PR may be prepared, never merged.
- `dev` deploys on push; `stage` moves only by `scripts/promote.sh stage`. The v2 dev database may be dumped to the SSD and recreated (D-030). Never touch the owner's Mac database, the v1 databases, production media or `knowscroll_pool` rows directly.
- Never print, echo, cat or interpolate a secret into any command, log, issue or report: that includes `.env` values, `/etc/knowscroll/**` env files and anything derived from them, such as a `DATABASE_URL` with a password. Name variables, not values. A provider response can carry a third party's credential (a presigned URL): redact at the recording boundary (CF-10).
- No provider credentials in the client, Git, logs or evidence.
- Destructive tests only on disposable accounts and databases.
- Never switch the branch of the shared checkout `/Volumes/Mrigesh SSD/knowscroll-product`; read other branches with `git show origin/<branch>:<path>`. `ls` can hang on the SSD: use `find` or `git ls-files`.
- Keep worktrees, caches, temp files, media and screenshots on the SSD (`/Volumes/Mrigesh SSD/knowscroll-dev/v2/`). Remove a worktree once its PR merges.
- No `pkill -f`, `killall` or wrappers that kill process groups; stop processes by the PID you started. No resets, force-pushes or edits to another agent's files.
- The repository is public on purpose. Never use a self-hosted runner, and never run a deploy workflow on pull requests.

For the owner-requested repository-wide maintenance pass, use the [single cleanup PR prompt](cleanup-pr-prompt.md). Its scope covers code, comments and READMEs across the repository in one PR. Organize commits by module so reviewers can follow each change.
