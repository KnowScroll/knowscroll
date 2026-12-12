# Rooms v6: engine rooms, private rooms, living residents, @people

Design doc. Written 11 December 2026. The owner approved the screens and the nine open picks on 11 December ("ok"), then answered the Reel limit and the delete list the same day. Calls marked "my call" are the designer's and were shown to the owner.
Facts about the code were read on `origin/dev` at `df22ac55`.

**The screens are the source of truth for the look.** Canvas: https://claude.ai/artifact/48sEjbnVJ75XAZjLvsWkps
- Page **"v5 — Rooms, Discord layout"**: the room layout (one channel list, threads, replies, reactions, Watch together, debates, the sky, Useful). Everything v5 draws stays, except what section 6 deletes.
- Page **"v6 — Engine rooms and private rooms"**: four explanation boards (V6_00 to V6_03), the engine room flow (V6_P01 to P08), the private room flow (V6_P09 to P12) and the desktop view (V6_D01).
- The discussion that led here is the owner's design session of 11 December 2026 (three rounds of questions); its answers are recorded on #958.

---

## 1. Why

Rooms feel dead today. There are 6 public rooms, one per library system. You find one only if you already know it is there. The same two AI residents, Nova and Halley, sit in every room. People cannot make rooms, and they cannot @ each other.

The owner wants rooms to come to people, and to be places where people talk with each other about what they read:
1. **The algorithm makes rooms.** It brings together people who do not know each other, around what they all read. Nobody else can join.
2. **People make private rooms with friends.** Any name, any topic.
3. **AI residents keep a room alive**, but only while a person is there to see it.
4. **People @ each other.** The name is highlighted and the person is told.

The owner also asked for clean code: delete what is no longer needed, and build one modular engine that can run many rooms of any kind.

## 2. Goals, non-goals, anti-goals

**Goals**
- Two kinds of room, and only two: **engine rooms** and **private rooms**.
- A matchmaker that puts 4 to 8 strangers with close reading into an engine room, and tops it up when someone leaves.
- Residents written per engine room by the engine, that talk only while a person is present.
- @mentions of people and residents, stored on the message, highlighted, and sent to the person as a notice.
- Replies and the five reactions in rooms, using the same message rules as Talk.
- "Make it a Reel" from a room, through cutroom-v2.
- One engine: a new room kind is a new rule set, not new code.
- The old rooms code and the 6 public rooms are deleted at the end.

**Non-goals (not in this build)**
- What-if Scrolls and "Continue" in rooms. They wait for the made-to-order Scroll writer (D-436, D-443). The owner will discuss what-ifs later.
- Private chats (DMs) with residents. Residents talk only in rooms.
- Push notifications to the phone. None exist in the app today. Mention notices are in-app (see 5.5). Push is a later step.
- Embeddings. Matching uses the catalogue's closeness scores, which exist.
- Showing that someone is typing. Typing stays a signal that only holds back residents (D-067).

**Anti-goals (a failure even if it works)**
- Bots talking to an empty room. A resident never speaks when no person is in the room.
- Rooms that leak what a person reads. Others in an engine room see the shared topic, never your reads and never why you were matched.
- An engine room that is mostly residents. Residents are a host, not the crowd.
- A list of empty rooms. A room opens only when at least 2 matched people said yes.
- Model spend that grows with the number of rooms. Spend follows people present, not rooms.

## 3. Constraints

- **Repo rules** (`AGENTS.md`, `docs/STATUS.md`): PRs target `dev`. No force-push, no reset. Module walls are enforced by tests (`*-wall.test.ts`, `write-boundary.test.ts`). Every behaviour change gets a decision record in `docs/v2/decisions.md`.
- **Privacy**: visibility is off by default (D-047). Matching reads private reading data, so it is **opt-in**: one yes, which can be taken back.
- **Residents run through the reasoning harness on MiniMax**, never writing to the database themselves. The MiniMax token plan is the cost limit, so one global safety cap protects it.
- **Labelled AI**: a resident always carries the ring mark and the coloured bubble edge, and screen readers say "resident, AI" (v5 rule; no AI pill).
- **Facts**: when the library covers the topic, a resident's answer rests on library passages chosen by code, as today. Without a passage, it speaks as a well-read person and is never shown as a checked fact.
- **Realtime**: socket hints plus polling, as today. No new realtime system.

## 4. Approaches

Three ways were weighed (TALK doc round 3):

| | Approach | Trade-off |
|---|---|---|
| A | Add the new features to the current rooms module (about 290 files, built for 6 public rooms) | Fastest start. The code stays shaped around public rooms, and every new kind adds special cases. |
| **B (picked)** | **A new modular engine of five parts. Move the good pieces of the old code into it, then delete the old code.** | More work up front. One engine runs any room kind, and the old special cases go away. |
| C | Rewrite rooms from scratch and throw the old code away on day one | Clean, but loses tested pieces that work: resident triggers and limits, presence, the typing hold, the room lock, Watch together, debates, the sky, Useful, reports. |

**The owner picked B** ("delete old code that is not needed, create new code nice and modular … so we can scale multiple rooms and have them use the same engine").

## 5. The design

### 5.1 The five parts

Each part knows nothing about which kind of room it serves. A room kind is only a rule set (5.2).

1. **Matchmaker.** Owns the opt-in, finds groups, sends invites, opens a room at 2 yeses, tops up, rests quiet rooms. It runs as a nightly job, plus a hook when a person's reading forms a new star.
2. **Rooms.** A room and its members, its kind and rules, its channels and threads, its look, its lifecycle (open, resting, deleted).
3. **Messages.** Sending, history, replies, the five reactions, Useful, mentions, hide and report. **Talk and rooms use the same message rules.** Talk already has replies and reactions (`social.messages.reply_to_sequence`, `social.message_reactions`). Whether rooms and Talk share one table or keep a table each is the builder's call (section 8), but the rules (reply, react, mention parsing and checking) are one piece of code.
4. **Residents.** Writes a room's cast. A director wakes only while a person is present, decides who speaks and when, and spends from the room's allowance. It talks through the reasoning harness, never to the database.
5. **Notifications.** Mentions, match invites and "someone joined". One setting per room: All, Mentions only (default) or Off.

Work is queued jobs keyed by room (pg-boss, as today), so rooms never wait on each other.

### 5.2 Room kinds as rule sets

| Rule | Engine room | Private room |
|---|---|---|
| Who makes it | The matchmaker | Any person |
| Join | Engine only. Nobody can ask to join. | By invite or link |
| Invite | Nobody | Any member. The maker can turn this off. |
| Residents | On, 2 or 3, written by the engine | Off. No AI at all. |
| Who looks after it | Nobody as a moderator. Everyone can report, block and leave. Reports go to the operator (the owner), who gets three new operator commands: hide a message, remove a person, close the room (my call: without them a report leads nowhere). Any member can start a thread or a debate. | The maker: rename, remove people, delete the room |
| Size | 4 to 8, topped up | Up to 20 |
| Rest | After 21 quiet days | Never. The maker can delete it. |
| Limit per person | Member of at most 3 engine rooms | Make at most 5 private rooms |

Numbers in this table are settings with these defaults, not constants in code.

### 5.3 Engine room lifecycle (board V6_01, screens P01 to P03)

1. **Opt in** (P01). A sheet, "Meet people who read what you read", with one toggle. It explains that others see only the room's topic. It can be turned off in settings at any time; turning it off stops new invites and does not remove anyone from a room.
   - **A claimed sharing profile is required**, as joining a room requires today, because members show by name. If the person has none, the sheet asks them to claim one first. Strangers in a room see what room members see today: name and face. (My call, following the existing rule.)
   - **Privacy of the data matching reads** follows the existing personal-data rules (`withPersonalScope`, AGENTS.md). Reads made while recording is paused never count. Clear and account deletion remove whatever matching kept about the person and cancel their pending invites. Room membership and messages survive Clear, as rooms data does today. Whether matching keeps a stored, opted-in copy of stars or reads live is the builder's call, as long as these rules hold.
2. **Nightly matching.** Over people who opted in and have room for another engine room. Groups of 4 to 8.
   - **The room's topic is a planet** (for example Black holes) that every member has formed on their own map (a `planet` object in Geography). If no planet gathers 4 people, the topic widens to a system whose star every member has formed, and `Catalogue.closeness` (D-446, per pair of systems; only 6 systems and 15 pairs exist) ranks near misses. (My call. In KnowScroll a star belongs to a system and a planet is a later, finer stage, so "planet first, system star second" is the rule the data supports.)
   - A person qualifies once they have formed at least one planet (my call), so a brand-new reader is not matched on one read.
   - A group must share at least one topic the library covers. Friends may land in the same room, but never a room made only of friends.
   - An operator command can run matching now and force a match for named test accounts on dev, so the flow can be checked with few users (my call).
3. **The room is written.** One model call names the room ("Black Hole Hours"), picks its look from the closed kit vocabulary (applied automatically after the code's contrast check; no operator approval step), and writes its residents (5.4). The number of candidate rooms written per night is capped by a setting, since a room that never opens still cost this call (my call).
4. **Invites** (P02). A card: the room's name, its topic, how many readers, its residents. Yes or Not now. An invite lasts 3 days.
5. **Opens at 2 yeses.** Before that, nobody sees an empty room. If fewer than 2 say yes in 3 days, the room is never opened and its invites expire.
6. **First visit** (P03). A resident greets the room with one opening question.
7. **Top-up.** When someone leaves and the room drops below 4, the matchmaker invites one new matched person on its next run.
8. **Rest.** After 21 days with no human message, the room rests: read-only, no residents, no top-ups. Members can still read it. It is deleted after a further 60 days (my call).

### 5.4 Residents

- **Fixed roles, written faces.** There are four roles: explainer, skeptic, storyteller and connector. Each role has fixed behaviour and limits in code. Explainer and skeptic exist today. The two new ones (my call):
  - **Storyteller**: tells the history or the human story behind a passage ("the night they first saw it").
  - **Connector**: links the topic to another Scroll or Reel in the library, or to something a member said earlier.
  - All four obey the same rule: a fact rests on a library passage, or it is not said as a fact. The engine writes, per room, each resident's name, voice and interests on top of a role (Vega the explainer, Rook the skeptic, in the screens). 2 or 3 per room.
- **Alive only while someone is present.** Presence is the 60-second lease that exists today. No person present means no resident call at all.
- **What wakes a resident:**
  - Asked: a person names the resident with @. Always answered, as today.
  - A question nobody answered, or a claim that went too far (today's triggers).
  - **A short scene** (P06). When a person is present and the room has been quiet for a few minutes, two residents have an exchange of 2 to 4 turns about something real: a passage, a new Scroll or Reel on the topic, or an earlier disagreement. The scene ends by asking a present person in by name, at most once per scene. Then residents wait for a person.
  - News: a new Scroll or Reel on the room's topic is posted with a one-line take.
- **Never:** speaking over someone typing (the typing hold stays), a scene with nobody present, a scene directly after another scene, DMs.
- **Budget (dynamic).** A room's allowance grows with the people present and their messages: every human message earns resident turns, and each present person adds a small allowance per hour. There is no fixed daily cap per room: the old 40-a-day cap goes. Today's per-hour limit (8) and "1 unprompted turn per 3 human messages" stay as ceilings on unprompted answers, so one busy room cannot flood (my call). Scenes have their own rule: at most one every 15 minutes while someone is present (a setting). One global daily safety cap protects the MiniMax token plan. When it is reached, residents go quiet everywhere and the room says so. Defaults are settings; the builder sets starting numbers and reports real spend after a week on dev.
- **Memory.** The room's memory, as today, so residents remember last week's argument.

### 5.5 @mentions and notifications (P04, P05, P08)

- **The picker** lists, in order: people here now, other people in this room, then residents. Private rooms have no residents section.
- **Stored mentions.** A message stores who it mentions (people and residents), checked by the server against the room's members and residents. Text that is not a member is just text.
- **Highlight.** A mention is a chip in the mentioned person's or resident's colour. A message that mentions you gets a yellow tint and ring with a "Mentions you" tag.
- **No @everyone and no @here.**
- **Notices are in-app** (my call: no push system exists). A mention adds to the room's unread count with a mention badge in Talk's list, and to the person's notices. Each room has All / Mentions only (default) / Off. Match invites have their own on/off.
  - No server notice store exists today; the device-local "ready" banners are the only notices. This build adds one: a notice row per person (mention, match invite, someone joined), hinted on the person's own inbox channel (`notifyInboxChanged`), not the room channel.
  - Talk's list merges rooms on the client today, with no unread count, preview or mute on a room row. Room rows gain unread count, mention badge and the notification setting.
- Mentioning a resident makes it answer, as today, and never counts against the room's allowance beyond the call itself.

### 5.6 Private rooms (P09 to P12)

- **Making one** (P09) is one sheet: name (anything), look (from the kit), friends to invite, and a copyable link. No topic picker is required, since there are no residents.
- **The room** (P10) is the same room screen, with no residents row and no AI menu.
- **The link** (P11). A friend who opens it sees the room's name and who is inside, and joins. If they are not friends with the maker yet, joining also sends the maker a friend request (my call). The link lasts 7 days, like the friend invite link (`ksfi_`), and the maker can revoke it.
- **The maker's menu** (P12): rename, look, invites on or off, remove a person, delete the room.

### 5.7 Inside any room (from v5)

- **One channel list**, Discord style, replacing the General, Feed and Topics tabs (this changes D-295). Threads hang off channels.
- **Reply and the five reactions**, the same as Talk.
- **The rule for old features: kept if the v5 or v6 screens draw it, deleted if not**, code included (owner, 11 December: "delete all old features we won't have and clean up their code as well").
- **Kept and moved into the new engine:**
  - Watch together, debates, the room sky with its constellation naming, Useful, reports, the away card, pins and pinned channels.
  - Question threads ("waiting for an answer").
  - The Feed channel as v5 draws it (V5_P10): member posts, votes by people only, Hot / New / Top, in both kinds of room. Resident finds appear there in engine rooms only (private rooms have no residents).
  - The "N here" faces in the room header (the live strip).
  - Deleted with no screen: the moderator's "replace room memory" (engine rooms have no moderator, private rooms have no residents).
  - "AI here" per person (Lively, Quieter, Off) and "Keep my messages out of what AI reads", in engine rooms only.
  - The residents' welcome line and their profiles (the residents sheet, P07).
  - Their behaviour does not change unless the v5 or v6 screens change it.
- **"Make it a Reel"** from the composer's + menu: a member asks for a Reel on a library Scroll shared in the room. The Reel posts back into the channel when ready.
  - **What exists today:** no person can order a Reel. Only the operator command `cutroom2 order --recipe <key>` does. Orders go by library recipe, the engine makes one Reel at a time (10 to 25 minutes) and refuses a second order while busy (`engine_busy`), and KnowScroll sees only `done` or `failed`.
  - **So this build adds:** a lookup from a Scroll to its recipe and to a released Reel of that recipe; a room Reel queue in front of the engine, fed one order at a time by a worker job; and a post-back into the channel.
  - **The card** (my call, because the engine reports no steps): "In the queue, N ahead of yours" → "Being made, about 15 to 25 minutes" → the Reel, or "Could not make this one" with nothing used up. This replaces the step list on v5's card until cutroom-v2 reports steps.
  - A third setting, `KS_ROOMS_REEL_WORLD_DAILY_CAP` (default 20), bounds total spend across all rooms. Reels follow D-459 to D-474. A Reel joins the library like any other Reel. If the library already has a Reel for that Scroll, it is posted at once and nothing is made.
  - **Who may ask, and the limit (owner, 11 December: "1 A, two reels a day and have dev setting so I can change this").** Any member, in both kinds of room. Each person may ask for **2 new Reels a day**, and each room for 3 a day. A new Reel costs about $0.30 to $0.60. Both limits are runtime settings in the repo's usual way: `KS_ROOMS_REEL_PERSON_DAILY_CAP` (default 2) and `KS_ROOMS_REEL_ROOM_DAILY_CAP` (default 3). They go in `docs/v2/engineering/runtime-configuration.md`, and dev's values go in `ops/vps/ansible` `group_vars/all.yml`, so the owner can change them without a code change. A Reel that already exists costs nothing and counts against neither limit.
- **Where rooms live:** in Talk's list, as today, with each room's emblem.

### 5.8 What others can see

- Inside an engine room: names, faces, messages. Never anyone's reads, stars or why they were matched.
- Outside any room: nothing. Engine and private rooms never show on anyone else's Universe or in any count.
- A room's station on a member's own Universe map stays, for that member only.

## 6. Deleted

- The 6 public subject rooms and the `rooms seed` command (`libraryRoomSeeds`).
- **Today** (the day's question), **Spot the flaw**, **polls and quizzes**, **Launch with Pixel**, **scouts**, the **Ask bar**.
- The General / Feed / Topics tabs, and the Activities row.
- **Not drawn in v5 or v6, so deleted with their code (owner confirmed 11 December):** flair (First answer, Good question, Flaw finder, Launch regular), the operator's kit approval step, and backdrop painting with the image model (D-170, D-171). An engine room's look comes from the kit automatically.
- Every old rooms file once its kept behaviour has moved into the new engine. Old tables and rows go in one reviewed step at the end. Before it runs, the builder posts a dry run (rows per table, and what changes for anyone on dev) and waits for the owner's "go".

## 7. Decisions that change

- **D-051** (people cannot make rooms) → people make private rooms, the matchmaker makes engine rooms, and nobody else makes rooms.
- **D-295** (General, Feed and Topics are tabs) → one channel list.
- **D-396** (residents do not continue each other) → residents may hold short scenes, only while a person is present, within the room's allowance.
- New decisions: opt-in matching and what others see; the two room kinds and their rules; resident roles and the dynamic budget; stored mentions and room notices; the deletions in section 6.

## 8. Left to the builder

- Table design, including whether room messages and Talk messages share one table or share only the rules.
- The matching method in detail, within 5.3 (closeness, group size, at least one library topic, the friends rule).
- Starting numbers for the dynamic budget and the global cap, reported back after a week on dev.
- How the five parts sit in the module layout and its wall tests.
- PR order. A reasonable order: messages (replies, reactions, mentions) → room kinds and private rooms → residents engine → matchmaker and engine rooms → Make it a Reel → delete the old code.
- Anything the screens do not show, the builder settles in the spirit of this doc and lists in the PR.
