# Status

**Updated:** 2 January 2027. This page says what is true now: what runs where, who works on what, and what is off on purpose. History stands in the issues and the [decisions](v2/decisions.md). Keep it under 900 words: when you add something, take out what is over.

## Where things run

| Place | Revision | What it is |
| --- | --- | --- |
| dev | [live revision and migration](https://app.dev.knowscroll.space/health) | Every merge to `dev` goes here by itself |
| stage | `8982391f` (9 October) | The v1 product. Moves only with `scripts/promote.sh stage` |
| main | `e5fdc319` (5 October) | The v1 product. Only the owner or XZNON moves it |

The settings of dev are in `ops/vps/ansible/group_vars/all.yml`; [runtime configuration](v2/engineering/runtime-configuration.md) says what each one does. The file on the server is written whole by Ansible: never edit it there.

## Who works on what now

Look here before you start. Add a line yourself when your work holds a folder or a number for more than one pull request: in the first commit, and out again with the last one. A single small pull request needs none.

| Issue | Branch | Folders it changes | Numbers it holds |
| --- | --- | --- | --- |
| [#1130](https://github.com/KnowScroll/knowscroll/issues/1130) Scrolls revamp | `claude/1130-scrolls-revamp` (draft #1131) | `packages/scroll-model`, `packages/ui/src/scroll`, `packages/backend/src/modules/content`, `supply`, `composer`, `evidence`, the client's Explore and reader, `migrations` | Decisions D-523 to D-542, migrations 0158 to 0162 |
| [#1132](https://github.com/KnowScroll/knowscroll/issues/1132) Clean code, faster checks, feature control | `claude/1132-*` | `.github`, `scripts`, tests, `access`, small removals everywhere else | Decisions from D-543 |

A migration number counts only once it is on `dev`: dev refuses one that sorts before one it has applied, so whoever merges later renumbers. 2,400 files differ on the Scrolls branch. Before you push, see whether yours are among them ([working beside a big branch](v2/engineering/contributing.md#beside-a-big-branch)).

**Open questions and wishes of the owner:** [#661](https://github.com/KnowScroll/knowscroll/issues/661) and the phone pass [#1121](https://github.com/KnowScroll/knowscroll/issues/1121).

## What a person has on dev

| Part | In one sentence | Read on |
| --- | --- | --- |
| Explore | Scrolls stand as covers and open in Folio, an essay with figures that hold; Reels play between them | [client](../apps/client/README.md), [Folio](../packages/ui/src/scroll/folio/README.md) |
| Universe | A map that grows from what the person really read; looking round writes no evidence | [client](../apps/client/features/universe/README.md), [geography](../packages/backend/src/modules/geography/README.md) |
| Talk and threads | Direct chats, threads about a series, calls before a part, search, emoji, reactions | [social](../packages/backend/src/modules/social/README.md), [messages](../packages/backend/src/modules/messages/README.md) |
| Rooms | Private rooms for friends, and engine rooms made by matching, with labelled AI residents. No public rooms, no moderators (D-501) | [rooms](../packages/backend/src/modules/rooms/README.md), [matchmaker](../packages/backend/src/modules/matchmaker/README.md) |
| Feature control | An admin gives Reels, Universe, Talk, threads and rooms to nobody, groups or everybody, without a release (D-522) | [how to work with it](v2/engineering/feature-control.md) |

## Off or limited on purpose

- **Made to order** is off in every world (D-436), and with it asking a question from a Scroll. **Quick answers** are off too: no world has a daily number for them.
- **Notices** are inside the app only: no push, no mail.
- **Folio** is on the web only; Android is [#740](https://github.com/KnowScroll/knowscroll/issues/740).
- **Scrolls in the formats v1 and v2** are not written any more, but stage and main hold them, so what reads them stays (D-442, D-443).
- **The new look of the Universe** stands behind a switch on the device: Settings, Accessibility, "Try the new Universe" ([#806](https://github.com/KnowScroll/knowscroll/issues/806)).

## Known gaps

- `makeExecuteAttempt` in `packages/backend/src/reasoning/application/execute-attempt.ts` is one function of 300 lines. Split it into named steps, as in `propose.ts`, when you touch it.
- A native app older than #651 reads a document with stage figures or a reveal as invalid (D-384).
