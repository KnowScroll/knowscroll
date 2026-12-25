# docs

`v2/` is current. `archive/` is history: do not take rules from it. Start at [v2/README.md](v2/README.md).

## Easy to break here

- A decision is one new file in `v2/decisions/`; old ones are not rewritten ([how](v2/decisions.md)).
- Do not edit the blueprint to match the code. Record the difference as a decision.
- The design exports `v2/design/KnowScroll-design-v2.1/` and `v2/design/v3/` are checked byte for byte in CI. Do not edit or add files there.
- Write short plain sentences. Say whether a thing is planned, implemented or verified on a running world, and link the evidence.
- The repository is public: no secrets, signed URLs or personal data.
- `STATUS.md` is kept by whoever coordinates the work.

## Check what you changed

From the repository root:

```sh
node --test scripts/issue-context/*.test.mjs   # decision file names and headings
git diff --check
```
