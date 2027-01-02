# Contributor workflow

Read the section you need; the root `AGENTS.md` links here. Set `KS_DEV_ROOT` to your development-data directory: on the owner's Mac `/Volumes/Mrigesh SSD/knowscroll-dev/v2`, on Windows `$env:KS_DEV_ROOT` in PowerShell. The pnpm store lies under it.

## How we work

The goal is a working product that follows the blueprint, in code a senior engineer would be glad to maintain. Process serves that goal and stays small.

1. **Issue first.** Every change belongs to a GitHub issue that names the goal, the blueprint sections, the design screens, the modules touched and what a person can do when it is done. Look in [status](../../STATUS.md#who-works-on-what-now) who works in the same folders, and add your line.
2. **One vertical slice per branch.** Branch `claude/<issue>-<purpose>` from freshly fetched `origin/dev`, in its own worktree (on the owner's Mac under `/Volumes/Mrigesh SSD/knowscroll-worktrees/`). A slice runs from contract to SQL, use case, HTTP or worker, client-core and screen, so it ends in something a person can use. Keep it reviewable, roughly under 2,500 changed lines without tests; split by slice, never by layer.
3. **Build and test here.** While you work, run the tests that cover your change. Before a push, run `pnpm check:changed`: it runs what CI will run for your change, and names what it leaves to CI. Integration tests need a disposable PostgreSQL (`KS_TEST_DATABASE_URL`), never an existing database. For UI work, use the app at phone and desktop widths and compare it with its design screen. After a change to recommendation, planet formation or new-content demand, run the [simulation lab](../../../tests/integration/simulation/README.md); a slice that fixes a known failure deletes its entry there.
4. **One review.** Somebody with fresh context reads the diff against the blueprint sections and this page and reports blocking findings only. Fix them; re-review only what changed. Green checks do not replace it: reviews have found wrong removals in green pull requests.
5. **Merge through the queue.** Open with `gh pr create --base dev`. Wait in the background with `node scripts/wait/cli.mjs <number> --head "$(git rev-parse HEAD)" --until green`, not with a loop of your own. Green, and no blocking finding open: `node scripts/merge/enqueue.mjs <number> --head <reviewed commit>`. The queue tests the change together with `dev` and squashes it. Never weaken an assertion, skip a check or hide a failing case to get green. When a check is red, read why before you run it again.
6. **Look at dev.** A merge is a release, so merge one at a time. Wait with `--until live`, then use the changed journey on dev with a disposable account.
7. **Report plainly.** Take your line out of `docs/STATUS.md` with your next pull request and say in the issue what the owner can try. Evidence is a link. Write short sentences that a newcomer can follow.

Commits and pull requests credit no tool and no second author; the merge command refuses it.

## Beside a big branch

- Before each push, list the files that both branches change. Aim for none, and give a file you must share the smallest possible change:
  `comm -12 <(git diff --name-only origin/dev... | sort) <(git diff --name-only origin/dev...origin/<their branch> | sort)`
- Read their branch with `git show`. Never touch their worktree, their branch or the ports they use.
- Take decision and migration numbers from fresh `origin/dev` just before you merge. [Status](../../STATUS.md#who-works-on-what-now) names the numbers a branch holds.
- After each merge, write down for the other side what changed in shared files and what must survive the conflict. What has to wait for their merge goes on a list in your issue.

## Code and documentation quality

- Names that describe intent, functions with one job, small files. A function past about 60 lines wants named steps.
- Explicit inputs, dependencies and typed outcomes. Pure rules stand apart from orchestration and adapters (`domain/`, `application/`, `adapters/`); other modules come in through `public.ts` only.
- No hidden database or network effects, and no durable promise in the background that nobody tracks.
- Defend at trust boundaries (HTTP input, model output, provider answers). Do not check again what the same process just built and checked.

**Junk.** Read your own diff before the review and take out what would leave everything the same: a wrapper, layer or option with one user; handling for a case that the types exclude; an error caught and turned into a value that looks right; a second copy of a helper that exists; support for a shape that nobody sends or stores; a comment that repeats the code or tells its history. Checks at trust boundaries, personal scope, erasure, money, locks and idempotency are never junk, however careful they look.

**Comments and READMEs.** TSDoc on public operations covers purpose, authority, effects, and what a failure or retry means. A comment says why something non-obvious exists. Every package and backend module has a README: purpose and ownership, entry points, its part in a real journey, configuration, verification and failure behaviour; a backend module also names its tables, jobs, notices, lock order and erasure. Organise it by behaviour, not by issue number, and mark what is only planned.

## Tests

- **A test stays if it catches a mistake that could really happen, that matters, and that nothing else catches.** Not a constant written twice, not the mock, not the same journey at five sizes.
- To remove one, plant the mistake it was written for. If no other test goes red, it was the only guard and stays. Guards for privacy, erasure, sign-in, money, migrations and access always stay, as long as what they guard exists.
- An unstable test is a fault in the app or in the test. Find the cause; no retry, no longer limit, no fixed wait.
- `node scripts/fixed-waits.mjs` counts sleeps in tests. Each file must have exactly its number in `scripts/fixed-waits.json`, and the number only goes down: after you remove waits, run it with `--write`.
- A measurement needs the machine for itself, three rounds in turns, and the numbers of both sides.
- Green here is no proof for CI when the browser is another build.

## Instructions for coding agents

Rules live in `AGENTS.md`: the root one, and a short one in each busy folder. Keep each one short.

- Codex reads the files from the repository root down to the folder it starts in. Started at the root, it reads a folder's file only when told to, so the root file tells it.
- Claude Code reads the `CLAUDE.md` beside each file, whose only line is `@AGENTS.md`. When you add an `AGENTS.md`, add that `CLAUDE.md` too.
- Gemini CLI reads the name set in `.gemini/settings.json`, and a folder's file when it opens a file there.

## Git hooks

`pnpm install` sets `core.hooksPath` to `.githooks` (not in CI, and not over hooks you already have). `pre-push` refuses every update of `main` and every push that is not a fast-forward; only `scripts/promote.sh live`, run by hand, may move `main`. `pre-commit` checks staged files for secrets, format and lint, and changes nothing. A branch older than the hooks has none until it merges `dev`.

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
- Never switch the branch of the shared checkout `/Volumes/Mrigesh SSD/knowscroll-product`; read other branches with `git show origin/<branch>:<path>`. On that Mac `ls` is an alias that can hang: use `command ls`. When a new script hangs without a word and runs through `sh` or `node`, macOS is stuck checking new programs, not our code.
- Keep worktrees, caches, temp files, media and screenshots on the SSD (`/Volumes/Mrigesh SSD/knowscroll-dev/v2/`). Remove a worktree once its PR merges.
- No `pkill -f`, `killall` or wrappers that kill process groups; stop processes by the PID you started. No resets, force-pushes or edits to another agent's files.
- The repository is public on purpose. Never use a self-hosted runner, and never run a deploy workflow on pull requests.
