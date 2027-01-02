---
name: make-a-pr-ready
description: Take a finished KnowScroll change from the last commit to live on dev - own read, checks, review, merge queue, a look at dev. Use when the code is done and before anybody is asked to merge.
---

# Make a pull request ready

1. Read your whole diff once as a stranger: `git diff origin/dev...`. Take out [junk](../../../docs/v2/engineering/contributing.md#code-and-documentation-quality) and every test that does not meet [the bar](../../../docs/v2/engineering/contributing.md#tests).
2. `git fetch origin && git merge origin/dev`. Never rebase.
3. `pnpm check:changed` in the background. Exit 0 means that CI will most likely pass; it also says what it leaves to CI.
4. `git log origin/dev.. --format='%an%n%b'`: only your account, and no line that credits a tool or a second author.
5. Push and open the pull request with `gh pr create --base dev --draft`, following the template. If this is the last one of your work, it takes your line out of `docs/STATUS.md`. Under "Not proved" stands what you really did not prove.
6. Ask for one review by somebody with fresh context who did not build it. Give them the diff and what it should do, not your conclusion. For a removal, ask them to prove that the code is needed.
7. Mark it ready and wait in the background: `node scripts/wait/cli.mjs <number> --head "$(git rev-parse HEAD)" --until green`. Red: read why it is red. An unstable test gets its cause repaired, not another run.
8. `node scripts/merge/enqueue.mjs <number> --head <reviewed commit>`. If the head has moved since the review, the new part is reviewed first.
9. Wait with `--until live`. Then use what you changed on dev with a disposable account.
10. Remove the worktree.

A pull request for `main` is never merged by an agent.
