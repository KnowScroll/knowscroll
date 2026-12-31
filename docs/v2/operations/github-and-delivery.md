# GitHub and delivery

Status: **Current contributor flow (D-394).** Sources: `../decisions/` D-002, D-004, D-011 and `../carried-forward-facts.md` CF-01–CF-04, CF-11, CF-23, CF-24, CF-26.

## Branches

| Branch | Role | Who updates it |
|---|---|---|
| `claude/<issue>-<purpose>` | One feature, one SSD worktree | Its agent |
| `dev` (default branch) | Deploys the dev world on push | Reviewed feature PRs based on `origin/dev` squash directly into `dev`; manual `workflow_dispatch` of `deploy.yml` may deploy any commit to dev |
| `stage` | Deploys the stage world on push | `scripts/promote.sh stage` only (fast-forward to the commit dev is running); the `promoters` team bypass admits it |
| `main` | Live | **Owner or XZNON only** (`scripts/promote.sh live` from their terminal, or merging the owner's PR). Agents never update it. |

Fetch the latest `dev` before starting an issue. Open the PR with `--base dev`. The old integration branch is historical (D-394).

## Settings that live in GitHub, not in Git

- Default branch `dev`. Rulesets `24594426` (main, stage, dev: no deletion, no force-push), `24608344` (only the `promoters` team — `Legend101Zz`, `XZNON` — updates `main` and `stage`), `25749459` (the historical integration branch: no deletion, no force-push) and `25423111` ("dev: v2 checks must pass"). That last one requires seven checks before a merge into `dev`: `integrity`, `static`, `backend`, `build`, `client`, `release` and `simulation`. Read it with `gh api repos/KnowScroll/knowscroll/rulesets/25423111`. Inspect the active GitHub rules when troubleshooting a blocked PR.
- Environments `dev` and `stage` hold `KS_DEPLOY_SSH_KEY` (a world-pinned deploy key whose forced command is `ks-gate <world>`); repository variables `KS_DEPLOY_HOST`, `KS_DEPLOY_KNOWN_HOSTS`. `production` waits for a reviewer.
- The repository is public on purpose (free runners and rulesets). Going private later: GitHub Team first, re-confirm rulesets/environments/team, give the server a read-only way to `git ls-remote` (it checks branch tips over public HTTPS). Going private does not undo exposure.
- The agent acts as `Legend101Zz`; GitHub cannot tell the agent from the owner. "Only the owner promotes to live" is discipline backed by two local guards: the `.githooks/pre-push` hook (turned on by `pnpm install`; it lets only `scripts/promote.sh live`, run in a terminal, move `main`) and `.claude/hooks/refuse-main-update.mjs`, which loads only for Claude sessions started inside a checkout of this repository.

## CI contract

- `.github/workflows/checks.yml` (workflow name `checks`) runs (D-440) on pull requests, on each merge queue candidate (`merge_group`), on pushes to `dev`, `stage` and `main`, and on manual dispatch. A newer push to a pull request cancels its older run; merge group, push and dispatch runs are never cancelled. A push run of a commit that a merge group, push or dispatch run of this repository already passed skips every job but `integrity` and passes; pull request runs are never taken as proof, and a re-run of a push run checks everything. `deploy.yml` and `scripts/promote.sh` require a **successful `checks` run on the exact commit**; never rename the file.
- `static`, `backend` and `client` are gates that pass only when all their parts passed: typed lint and everything else that only reads the code; the backend's unit tests and two parts of its integration tests; `client build` (the two exports), the client tests in parts, and the browser smoke on up to eight machines (`client e2e (i/n)`). The browser tests are shared out by recorded time ([`e2e/split.mjs`](../../../apps/client/e2e/README.md)).
### What a pull request runs

A pull request into `dev` runs only the checks its change can affect; the merge queue (on for `dev`) then runs everything on the exact commit that lands, so **some failures show only in the queue**. The `plan` job decides ([`scripts/checks/decide.mjs`](../../../scripts/checks/decide.mjs)) and says what it chose, and why, in its log and job summary. Which side a workspace package is on comes from the manifests.

| The change | Runs |
|---|---|
| Only text (`docs/**`, `*.md`) and deploy files no check reads (`ops/vps/ansible/` except the Caddy files) | `integrity`, the format check |
| Backend side (`apps/api`, `apps/worker`, `packages/backend`, `migrations`, `tests/integration`, a document a test reads) | every backend job, `simulation` included, and `static`; no client job |
| Client side (`apps/client`, `packages/ui`, `client-core`, `design-tokens`) | `static`, `client`; of the backend only the tests that can see client files (they walk the repository, or read a path on the client side) |
| Both sides, or client code that backend tests run (the Reel recorder in `client-core` and what it imports) | both of the above |
| Anything used by both sides (`contracts`, `scroll-model`, `scene-core`), a manifest, lockfile, configuration, workflow, `scripts/`, the plan itself, or a path no rule knows | everything |

- On the client side, when only `apps/client` source changed, jest runs the tests related to the changed files plus those that read files or the route tree at run time. The browser smoke runs the specs of the changed folders and of the folders that import them ([`scripts/checks/browser-areas.mjs`](../../../scripts/checks/browser-areas.mjs)); a shared folder runs all of them. A spec that writes out the address of a screen belongs to that screen's area; `plan.test.mjs` holds the map to it.
- Merge group, dispatch and non-reused push runs, and pull requests into any other branch, always run everything. A plan that fails normally writes nothing, so everything runs. `simulation`, `build`, `release` and the gates believe `skip` only from a plan that succeeded.
- A required check that failed only in the queue: read the merge group run, fix on the pull request, queue again.

- A deploy that fails with "no successful push, merge group or dispatch checks run" looked before GitHub listed the finished run. Re-run that deploy (`gh run rerun <id>`) and confirm the commit with `/health`.
- To deploy a feature branch to dev, dispatch `checks` on it first, because a feature branch has no push run: `gh workflow run checks.yml --ref <branch>`, then, once it passed, `gh workflow run deploy.yml --ref dev -f ref=<sha>`.
- Never a self-hosted runner (fork PRs could run code on the server); `deploy.yml` never runs on pull requests; a running deploy is never cancelled (that could cut an SSH session mid-migration); GitHub replaces an older *pending* deploy with the newest. On `dev`, a push deploy whose commit is no longer the head of `dev` when its checks have passed stops before its first SSH step, so merges that land close together deploy once (D-440). Actions are pinned by commit SHA.
- Merge rule (D-394): green checks on the feature head and an independent review with no blocking finding. After merge, verify the dev deployment and exercise the changed journey.

## Deploy and promotion (v2 path, S1.5)

A v2 release is built once by `checks` and uploaded as an artifact; the deploy downloads that exact artifact, verifies its SHA-256, ships it to the server through the world's gated key, and `ks` verifies every file hash, migrates, switches the world to the v2 unit set and waits for `/health` to report the commit and artifact hash. Stage reuses the release already on the server. See `environments.md` (written with #228) for the server side and rollback.
