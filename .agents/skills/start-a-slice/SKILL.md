---
name: start-a-slice
description: Start work on a KnowScroll issue, from the issue to a worktree of its own. Use before the first change of a new piece of work.
---

# Start a slice

1. `pnpm issue-context <number>` prints what to read. Without an issue: `pnpm issue-context new "short symptom"`, then open one.
2. Look in `docs/STATUS.md`, "Who works on what now". Does somebody change the same folders? Then agree in the issue who goes first, and read [Beside a big branch](../../../docs/v2/engineering/contributing.md#beside-a-big-branch).
3. From the shared repository:
   ```sh
   git fetch origin
   git worktree add <worktrees folder>/<issue>-<purpose> -b claude/<issue>-<purpose> origin/dev
   ```
   Then `pnpm install` in it. It also turns on the Git hooks.
4. `git config user.name` and `user.email` must be the GitHub account that opens the pull request. Agents share one repository config, so look, and set it for this shell (`GIT_AUTHOR_NAME` and so on) if it is another.
5. Read the `AGENTS.md` and the README of each folder you will change.
6. Does your work need a line in the table of `docs/STATUS.md`? The sentence above the table says when. Then the first commit adds it: issue, branch, folders, and the decision or migration numbers you hold.

Done when the worktree is clean and you can say in one sentence what a person can do after this slice.
