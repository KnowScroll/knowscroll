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

- The facts are the twin Scroll's claims at its **current** revision (documented or synthesis, in provenance order, at most 48). Fewer than 6
  is `too_few_facts` and nothing is sent. The request text is the Scroll's title and dek. It asks for 45 seconds and the engine refuses a cut
  over 119 (D-485, which amends D-474).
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
