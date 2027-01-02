# Repository scripts

Run these commands from the repository root after the frozen workspace install. They support
contributors and operators; a script with no TypeScript importer can still be a public CLI.
Package scripts, hosted workflows and the operation runbooks are its callers.

## Choose the operation

| Entry point | Caller and effects | Check or recovery |
| --- | --- | --- |
| `pnpm issue-context 679` or `pnpm issue-context new "short symptom"` | Contributors; reads tracked files and optionally GitHub, prints reading pointers. Creates no issue or branch. Its test also checks the [decision log](../docs/v2/decisions.md) file names and headings. | `node --test scripts/issue-context/*.test.mjs`; [usage](../docs/v2/engineering/issue-context.md) includes offline mode. |
| `pnpm check:changed` | Contributors, before a push; runs here what CI will run for the changes since `origin/dev`, committed or not, at most three processes at once and within half of the memory, and says what it leaves to CI. With `KS_TEST_DATABASE_URL` it runs the integration tests too. Fetches nothing and writes only build output. | Exit 0 only when every check passes. No Git hook runs it. |
| `node scripts/fixed-waits.mjs` | Contributors and CI; counts fixed waits in test files against `scripts/fixed-waits.json`. `--write` lowers the baseline. | `node --test scripts/fixed-waits.test.mjs`. It refuses a file whose count differs from its baseline; the baseline only goes down. |
| `pnpm lint` | Contributors and CI; runs typed ESLint in separate processes so the whole tree fits in memory. It checks every part even when one fails. | Exit 0 only when every part passes; `--fix` is forwarded to every part and edits files. |
| `node scripts/checks/static.mjs lint`, `others` or `text` | CI (`static`); runs lint, or every other check that only reads the code, side by side within the machine's cores and memory. The probes put files into the working tree and take them out again, so they run last and alone. | Exit 0 only when every check passes; each check's output is in one piece. `node --test scripts/checks/*.test.mjs`. |
| `node scripts/build-cutroom-wire.mjs` | Backend build; compiles pinned wire schemas into backend `dist/`, preserving source bytes. | Build and integrity CI verify it; never edit the vendored schema to fix generated output. |
| `node scripts/check-library-sources.mjs --only seasons,tides` | Operator source check; imports the built backend and fetches public pages through the production research policy. No model call or database write. | Prints counts/refusal codes and failed URLs; exit 1 if a recipe fails. Wait between requests rather than bypassing fetch policy. |
| `node scripts/release/build.mjs --out "$KS_DEV_ROOT/tmp/cleanup-release"` | CI release builder; requires built API, worker and web output. Writes a release tar and checksum under the chosen output directory. | Uses the host's release validators. Build once and promote the same bytes; rebuilding one commit need not reproduce the same artifact. |
| `node scripts/release/smoke.mjs <release-tar>` | CI/operator artifact validation; checks and unpacks the tar into temporary storage. | `--start` also migrates and starts API/worker, so use only a disposable database. See [release operations](../docs/v2/operations/environments.md). |
| `node scripts/wait/cli.mjs 1133 --head "$(git rev-parse HEAD)" --until green` (or `merged`, `live`) | Agents that wait for a pull request: start it in the background, once, instead of a loop of your own. Reads GitHub through `gh` and dev's `/health` every half minute; changes nothing. | Its last line is `RESULT <WORD> #<number> <head> <detail>`. Exit 0 only for GREEN, MERGED and LIVE; the other words and codes are in [`verdict.mjs`](wait/verdict.mjs). No RESULT line means that it was killed: look again. Tests: `node --test scripts/wait/verdict.test.mjs`. |
| `node scripts/merge/enqueue.mjs 1133 --head <reviewed commit>` | Puts a green pull request into dev's merge queue, pinned to the commit that was reviewed. Needs a `gh` sign-in that may merge. A merge is a release: wait for `live` afterwards. | Says why it refuses: another head, a draft, a check that is not green, or a commit or text that names somebody else than the author. `node --test scripts/merge/refusal.test.mjs`. |
| `scripts/promote.sh stage` | Coordinator promotion; checks dev health and the exact commit's successful checks before moving stage. | Follow the [promotion runbook](../docs/v2/operations/environments.md#promote-scriptspromotesh-stage). Live promotion is owner-only. |

The examples use authored recipe names and local output paths, not live requests or credentials.
`KS_DEV_ROOT` must name the dedicated data directory. The release builder needs GNU tar; read
[the release workflow](../.github/workflows/checks.yml) (job `release`) for its build prerequisites
and environment.

## Where to read next

- [Issue-context implementation](issue-context/cli.mjs) and its [tests](issue-context/lookup.test.mjs).
- [Release builder](release/build.mjs), [file helpers](release/files.mjs), [smoke runner](release/smoke.mjs).
- [Host release policy](../ops/vps/tool/plan.ts) and [tree checks](../ops/vps/tool/tree.ts), shared by the
  builder, smoke runner and root-operated host tool.
- [Scroll source-check procedure](../docs/v2/operations/scroll-production.md) and
  [public-page boundary](../packages/backend/src/infrastructure/research/README.md).

Run `node --test ops/vps/tool/plan.test.ts ops/vps/tool/tree.test.ts ops/vps/backup/scripts.test.ts`
for pure release/recovery fixtures. They do not deploy, exercise a real systemd host or prove a
production rollback. Hosted integration and installed-release checks remain separate.
