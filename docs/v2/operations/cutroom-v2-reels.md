# Ordering Reels from cutroom-v2 (operator runbook)

Status: **implemented against a fake cutroom-v2, not yet run against the real one.** Slice 4.3 of #906 (#912). The first real order is the
first run of this code against the engine, so do it with the coordinator watching and log it in #906.

`cutroom2 order` asks cutroom-v2 (hosted as in `cutroom-v2.md`) for one Reel made from a twin Scroll's claims. It spends: a job costs about
$0.3 to $0.6 (D-464). There is no dollar cap, only at most four cuts a job inside the engine, so **every real job's cost is logged in #906**.
Reels made before this path (the old Cutroom, D-030) are not touched.

## The operator line

The worker's operator reads its settings from the environment. Source the env files inside the shell and never print them. Do not `cat`,
`echo`, `env` or `set -x` here. `knowscroll.env` holds the engine's URL and Bearer token (`KS_CUTROOM_V2_URL`, `KS_CUTROOM_V2_TOKEN`).

```sh
sudo sh -c 'set -a; . /etc/knowscroll/dev.v2.env; . /etc/knowscroll/secrets/v2-dev/database.env; . /etc/knowscroll/secrets/cutroom-v2/knowscroll.env; set +a; cd /srv/knowscroll/dev/current/worker && exec runuser -u ks2-dev -- /usr/bin/node dist/operator.js cutroom2 status'
```

Replace `status` with any command below. Each prints one JSON line (never request bytes, result text or the token). Exit 0: done or under
way. Exit 2: refused or not ready yet. Exit 1: failure. `order` and `resend` work in worlds dev, stage, ci and local only.

## Order

```sh
... cutroom2 order --recipe <recipe key> [--research] [--template <name>]
```

- The facts are the twin Scroll's claims at its **current** revision (documented or synthesis, in provenance order, at most 48). Fewer than 3
  (6 before D-519) is `too_few_facts` and nothing is sent. The request text is the Scroll's title and dek. It asks for 45 seconds and the engine refuses a cut
  over 119 (D-486, which amends D-474).
- `--research` sends no facts and `research: true`. The Reel is not the twin's: it gets a unit of its own (`cutroom-v2-research-<order id>`),
  no region and no coverage (D-465).
- The exact request bytes are stored on the attempt and committed before the one POST (D-473). One job per request id (`ks-<world>-<hex>`).
- Answers: `accepted` (a job exists; follow it), `unknown` (no answer came; see below), `refused` with a code: `engine_busy` (another request is
  dispatched, running or unknown: wait or follow it first), `in_progress`, `already_published` (one Reel per twin revision), `too_few_facts`,
  `twin_missing` (the Scroll is not served or is held at the review gate), `recipe_unknown`, `engine_down`, `request_conflict` (409),
  `unauthorized`, `bad_request`, `world`.
- Run one at a time. A job takes 10 to 25 minutes.

## Follow

```sh
... cutroom2 follow --recipe <key> [--wait-seconds 1800]
... cutroom2 follow --attempt <uuid>
```

Reads the job, records how it ended with its cost and the engine's verdict, and, for an approved cut (D-466), copies the file, checks it and
publishes the Reel in the twin's unit. Safe to repeat. `--wait-seconds` polls every 20 s (at most 3600). Codes: `running`, `closed` (failed,
not approved or a result that does not pass: nothing was published, the cost is still on record), `held` (try again: `twin_changed` means the
Scroll moved on since the order, `engine_unreachable`, `dispatch_in_progress`), `unknown`, `published` (with the Reel's asset id and
coverage). `follow` leaves a request that was dispatched less than 30 s ago alone, because an `order` may still be waiting for its answer.

## When no answer came (unknown) and resend

A timeout, a dropped connection or a 5xx leaves the attempt `unknown`: the engine may have the job.

1. `follow --attempt <uuid>` looks the request up by its request id. A job found is adopted. `unknown_not_found` means the engine has none.
2. Only then `cutroom2 resend --attempt <uuid>`. It looks the request up again first, then sends the **identical stored bytes under the same
   request id**. If the first POST had arrived after all, the engine answers with its job and queues nothing.
3. Give up with `cutroom2 write-off --attempt <uuid> --reason "<why>"`. This proves nothing about the engine and frees the world for the next order.

A new take (after a refusal, a failed job or a cut that was not approved) is a new `order` with a new request id; it costs again.

## Orders from rooms ("Make it a Reel", #966, D-500)

Since Rooms v6 the worker also orders. A member of a room asks for the Reel of a library Scroll, and the job `rooms.reel-feed` places the order, once a minute, through the same code as `cutroom2 order` and `follow`. It is on only where `KS_ROOMS_REEL_ENABLED=1` (dev today). It is not run by hand and it prints nothing.

- **They share the ledger and the rule of one job at a time.** A room's order is a row in `content.cutroom_v2_orders` and an attempt in `content.cutroom_v2_attempts`, like yours. While any attempt of the world is dispatched or running, `engine_busy` holds the next order, whoever it is for. A room request stays `queued` and the feed tries again a minute later. **Before you run `cutroom2 order` by hand, look at `cutroom2 status` and at the queue below.** The feed may have just taken the engine, and your order will then be refused as `engine_busy`. The reverse also holds.
- **Limits.** One person, one room and the world have a limit each for the UTC day (`KS_ROOMS_REEL_PERSON_DAILY_CAP` 2, `KS_ROOMS_REEL_ROOM_DAILY_CAP` 3, `KS_ROOMS_REEL_WORLD_DAILY_CAP` 20 on dev). They are set in `ops/vps/ansible/group_vars/all.yml` (`ks_v2_rooms_reel_*_daily_cap`). Your own `cutroom2 order` counts against none of them. A job that the engine finished and that was then closed without a Reel (the cut was not approved, the result was unreadable, the import failed, the job failed) **counts** like a made Reel, because it was paid for.
- **A recipe that failed that way is not ordered again from rooms on the same UTC day.** The ask is refused ("This Reel didn't pass its check today; try again tomorrow"), and so is a queued request for it at the feed (it ends refused, nothing used). Your own `cutroom2 order` is not held back by this. The rule reads the ledger, so a failed job you ordered holds back a room's order for the day too.
- **A request gives up by itself only in the queue:** after 12 hours of waiting for the engine, it posts "Could not make this one", and nothing is counted. **A request the engine holds is never given up on while its attempt is open.** After 3 hours the worker logs `rooms.reel_attempt_slow` (a warning, with `running` or `waiting`) every turn and keeps following. Look at `cutroom2 status`; if the attempt is stuck (`unknown`, no job found), write it off (below) and the feed ends the request.
- **Every turn follows whatever attempt is in flight, whoever ordered it.** The feed does not need a request row to follow an attempt: a room deleted while its Reel was made, an account deleted before the request was written down (`rooms.reel_attempt_unowned` in the log), or your own `cutroom2 order` are all followed, copied and published by the next turn. Their Reel goes to the library, and nobody gets a card.
- **See them.** `cutroom2 status` shows every attempt, whoever asked. The room side is in `rooms.reel_requests`: a row for each ask, with `state`, `attempt_id` (join it to `content.cutroom_v2_attempts.id`), `failure_code` and the UTC `day`. A `joined` row is a second ask for a recipe already live, and it spends nothing. Count the day's spend as the attempts whose `attempt_id` appears in `rooms.reel_requests`. `/operator/reels` lists the orders as before.
- **Stop them.** To stop new asks, set the three limits to 0, or set `KS_ROOMS_REEL_ENABLED` to 0 (Ansible, then restart the API and the worker). With the switch off the feed still runs wherever the worker holds the engine's settings, but it only **follows**: nothing new is ordered, and a job that is already at the engine is followed, its Reel copied and published, and its card posted, until none is left. So you do not need to run `cutroom2 follow` by hand after turning the switch off. You do if the worker has no `KS_CUTROOM_V2_URL` (no drop-in): then nothing follows, and `cutroom2 follow` brings the Reel in as for any order. The requests that are still queued wait, and the feed orders or gives them up on its next turns once the switch is on again. To let go of an attempt whose answer never came (`unknown`), follow the steps in "When no answer came (unknown) and resend": `cutroom2 write-off --attempt <uuid> --reason "<why>"`. The feed then ends the room's request as failed at its next turn, with a failure card, and counts nothing.
- **The worker needs the engine's settings.** It reads `KS_CUTROOM_V2_URL` and `KS_CUTROOM_V2_TOKEN` from the drop-in `/etc/systemd/system/ks2-worker@dev.service.d/cutroom-v2.conf`, which the `cutroom_v2` role writes (`--tags cutroom_v2`). With the switch on and no drop-in the worker refuses to start. Restart it after the role runs.
- **Spend.** A room's Reel costs the same, about $0.3 to $0.6, and its cost is on its attempt like any other. After rooms have ordered on dev, report how many Reels and what they cost from `cutroom2 status` (`totalCostUsd`), in #906 as for every real job.

## Reels for every Scroll (#1063, D-517)

On dev the worker also orders a Reel for a Scroll nobody asked for, and publishes a cut the engine did not approve. Both are the owner's MVP request of 19 December 2026 (D-517, amending D-466): a Reel for every library Scroll now, better ones later.

- **What is ordered.** When a turn of `rooms.reel-feed` has ordered nothing for a room and the engine holds nothing, the worker orders the Reel of the oldest admitted factual Scroll that has none. A room's request always goes first. A Scroll is left out when its recipe is retired, it is held at the review gate, its explanation unit already has a Reel (an old Cutroom one counts), or it has had `KS_LIBRARY_REEL_TAKES` (2) attempts that ran the engine or that the engine turned away. A Scroll the order refuses (too few facts, no twin) is passed over, and one whose job failed after the engine ran waits until the next UTC day. It goes through the same code as `cutroom2 order`, so one job at a time still holds and your own order may be refused as `engine_busy`.
- **Cuts that are published.** With `KS_REELS_PUBLISH_UNAPPROVED=1` a finished cut is published when the result and the file pass every check except cutroom-v2's own verdict. `cutroom2 status` still shows `approved` as the engine gave it, and so does the Reel's provenance. An attempt that was refused earlier for `result_not_approved` stays refused: only new cuts are published. The cutroom-v2 service itself runs with `CUTROOM_APPROVAL=render` (`ks_cutroom_v2_approval`).
- **Limits.** `KS_LIBRARY_REEL_DAILY_CAP` (60 on dev) attempts sent in a UTC day, whoever ordered them, and `KS_LIBRARY_REEL_SPEND_CAP_USD` (33.01 on dev) in all, counted over every attempt of the world. Dev's figure is the owner's $30 plus the $3.01 that dev's earlier attempts count for (the $1.81 on record and two failed jobs at $0.6). A failed job has no cost on record, so it is counted at $0.6 (`UNREPORTED_REEL_COST_USD`, the top of D-464's range). Five failed requests in a row stop the library for the rest of the UTC day (the world's last 5 sent requests that ran the engine or that the engine turned away all ended today with no Reel; one with a Reel breaks the streak, and an operator's adopted test cut does not count), and it picks up by itself the next UTC day. If cutroom-v2 itself turns a request away (bad token, bad request) the turn ends at once. They are `ks_v2_library_reel_daily_cap` and `ks_v2_library_reel_spend_cap_usd` in `ops/vps/ansible/group_vars/all.yml`.
- **See it.** The feed logs `rooms.reel_fed` with `library_ordered`, `library_in_progress`, `library_busy`, `library_engine_down`, `library_held`, `library_none`, `library_refused`, `library_capped_daily`, `library_capped_spend` or `library_capped_failures`. Never request bytes, result text or tokens.
- **Stop it.** Set `ks_v2_library_reel_enabled` to 0 (Ansible, then restart the worker). A job already at the engine is still followed and published. To also refuse unapproved cuts again, set `ks_v2_reels_publish_unapproved` to 0.
- **Spend.** Every real job still gets its line in #906 (the recipe, the attempt, `approved`, the cost, the Reel). Read the total from `cutroom2 status` (`totalCostUsd`): it is the figure the spend cap is held against.

## Status and cost

```sh
... cutroom2 status
```

Every order and attempt of this world: state, job status, approved, cost, copied file, Reel and codes, and `totalCostUsd`. The same data is in
`content.cutroom_v2_orders` and `content.cutroom_v2_attempts`; the event `content.cutroom_v2.job_finished` carries the cost of each job.

## After every real job

Add a line to #906: the recipe, the attempt id, the job id, `approved`, the cost from `status`, and the Reel's asset id. A failed job with no
result shows `cost_not_reported`; log it as "cost unknown" and look at the engine's own `run.json` on the server. Open `/reel/<asset id>` as a
person to see the Reel beside its Scroll.
