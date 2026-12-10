# cutroom-v2 on the server

Status: **role applied on the server 2026-12-10, service not started.** Slice 3 of #906 (#907).
The old Cutroom was removed in #914 (D-469; `cutroom-and-spend.md` is history only), so this is the only reel maker once it is started.
Removing the role does not remove what it once installed on a server: `ks-cutroom@.service`,
`/usr/local/lib/knowscroll/cutroom-run`, `/etc/knowscroll-cutroom/` and the `ks-cutroom` user stay in place. On botnix
`ks-cutroom@pool` was checked inactive and disabled (2026-12-10) and `/etc/knowscroll/cutroom-pool.env` does not exist.
Leave those files alone; cleaning up the old secrets and unit is the owner's call.

cutroom-v2 turns a request into a vertical reel. Its code is the public repository
`KnowScroll/cutroom-v2`; this page is only about hosting it. It listens on loopback only, runs as its
own user, and may never take memory, CPU or disk time from Postgres or the worlds.

## What runs, and where

| What | Where |
|---|---|
| Unit | `ks-cutroom-v2.service` (`node src/cli.ts serve`), port 8798 on 127.0.0.1 (8797 was the old Cutroom's) |
| User | `ks-cutroom-v2`: system user, no login, no home, in no world's group |
| Code | `/srv/knowscroll/cutroom-v2/releases/<full commit>/` (root-owned, read-only to the service); `current` is a link to the pinned one |
| Jobs and cache | `/srv/knowscroll/cutroom-v2/var/` (`CUTROOM_VAR`, owned by the service, 0750) |
| Settings, no secrets | `/etc/knowscroll-cutroom-v2/settings.env` |
| Secrets (root, 0600) | `/etc/knowscroll/secrets/shared/minimax.env` (MINIMAX_API_KEY, shared with the worlds), `/etc/knowscroll/secrets/cutroom-v2/providers.env` (OPENROUTER_API_KEY, put there by the owner), `.../api.env` (CUTROOM_API_TOKEN, made by the role), `.../knowscroll.env` (KS_CUTROOM_V2_URL and KS_CUTROOM_V2_TOKEN, for KnowScroll) |
| Chrome | Google Chrome stable from Google's apt repository, `/usr/bin/google-chrome` |
| Pinned version | `ks_cutroom_v2_commit` in `ops/vps/ansible/group_vars/all.yml` (a full sha) |

Limits in the unit: `MemoryMax` and `MemoryHigh` from `ks_cutroom_v2_memory_max` and
`ks_cutroom_v2_memory_high` (the group_vars say how they are chosen), `MemorySwapMax=0` (at the cap the
render is killed, not swapped out), `Slice=ks-cutroom.slice` (the cap for all renders, defined in
roles/cutroom_v2), `CPUWeight=20`, `IOWeight=20`,
`Nice=10`, `OOMScoreAdjust=700` (above every world, so the kernel kills it first), `TasksMax=512`. The sandbox is
`NoNewPrivileges`, `PrivateTmp`, `ProtectSystem=strict` (writes only to `var/`), `ProtectHome`, and
`/etc/knowscroll` hidden from the program. `RestrictNamespaces` is not set, because Chrome's sandbox
needs user namespaces. Chrome is never started with `--no-sandbox`.

**Nothing in the var folder is ever deleted.** Every job folder is a reel the owner keeps. The role
never removes, empties or recurses into it, and no cleanup job may either.

## Apply the role (the orchestrator's step)

Ansible runs on the server from a root-only virtualenv, from a copy of `ops/vps/ansible` at the merged `dev`
commit. Apply this role alone:

```sh
ansible-playbook -i inventory.yml -c local --tags cutroom_v2 site.yml --check --diff   # read every change
ansible-playbook -i inventory.yml -c local --tags cutroom_v2 site.yml
ansible-playbook -i inventory.yml -c local --tags cutroom_v2 site.yml --list-tasks     # only this role's tasks
```

The role needs both key files first and stops with a message naming the missing file or variable
(it looks only for the variable's name, never its value). It does not start the service while
`ks_cutroom_v2_start` is false (the default). It never restarts Postgres, Caddy or any `ks2-*` unit.
In a preview, tasks that cannot preview (the Chrome install, the clone, the token, the checks) are skipped.

Before the first start:

1. **Chrome's sandbox.** Ubuntu 24.04 limits unprivileged user namespaces with AppArmor
   (`kernel.apparmor_restrict_unprivileged_userns=1`). The `apparmor` package ships a profile
   `chrome` for `/opt/google/chrome/chrome` that allows them, so check `aa-status | grep -w chrome`
   (the profile must be loaded; `/etc/apparmor.d/chrome` must exist) and
   `sysctl kernel.apparmor_restrict_unprivileged_userns`. The role's task "Chrome starts for the service
   user with its own sandbox" runs Chrome headless as `ks-cutroom-v2` and fails if it cannot start.
   That check does not apply the unit's systemd limits, so look at the first real start's journal too. If it
   fails, fix the AppArmor side (a `local/chrome` addition); do not add `--no-sandbox`.
2. **Measure one real render's memory** (Chrome, FFmpeg and Node together) and set
   `ks_cutroom_v2_memory_max` and `ks_cutroom_v2_memory_high` (the second a little under the first).
   The server has 5.9 GB and the worlds and Postgres come first.
3. Set `ks_cutroom_v2_start: true` in a change of its own and apply again, or start the unit by hand:
   `systemctl enable --now ks-cutroom-v2`.

## Look at it

```sh
systemctl status ks-cutroom-v2
journalctl -u ks-cutroom-v2 -n 100 --no-pager
curl http://127.0.0.1:8798/health          # {"ok":true}
```

Post and read a job on the server (the token stays in the file; never print it):

```sh
sudo sh -c 'set -a; . /etc/knowscroll/secrets/cutroom-v2/knowscroll.env; set +a
  curl -s -H "Authorization: Bearer $KS_CUTROOM_V2_TOKEN" -H "content-type: application/json" \
    -d "{\"request\":\"how big is the Sun\",\"seconds\":45}" "$KS_CUTROOM_V2_URL/reels"'      # 202 {"id":"..."}
sudo sh -c 'set -a; . /etc/knowscroll/secrets/cutroom-v2/knowscroll.env; set +a
  curl -s -H "Authorization: Bearer $KS_CUTROOM_V2_TOKEN" "$KS_CUTROOM_V2_URL/reels/<id>"'   # status, stage, report
```

Posting a job spends real provider money: follow the budgets in `docs/v2/engineering/contributing.md`
("Providers and money"). A job's folder is `var/runs/<id>/` (`run.json`, `report.md`, one `reel-v<n>/reel.mp4` per cut).
The dev worker reads `KS_CUTROOM_V2_URL` and `KS_CUTROOM_V2_TOKEN` through a drop-in
(`ks2-worker@dev.service.d/cutroom-v2.conf`); it takes effect at the next deploy's restart, because the role never restarts a `ks2-*` unit.

## Stop it

Stop the unit: `systemctl stop ks-cutroom-v2`. On SIGTERM `serve` stops taking requests and the engine
stops its own process tree (Chrome and FFmpeg); systemd then removes anything left in the unit's control group
(`TimeoutStopSec=60`). A job that was running is resumed by the next start. **Never kill Chrome or Node by name or
with `pkill`**: stop the unit, and kill nothing else.

## Change the version

Set `ks_cutroom_v2_commit` to the new full sha in a pull request and apply the role. It makes a new
`releases/<sha>/` folder, moves `current`, and leaves the old release and the var folder alone. The running
service keeps the old code until you restart it, so restart it when no job is running (or accept that the
running job is resumed from its checkpoints).

## Not proved yet

- The role has not run on the server: no clone, no `npm ci`, no Chrome install, no token, no start.
- Chrome's sandbox under AppArmor for this user is not proved until the role's check passes on the server.
- Memory was measured on a re-render from checkpoints (2704 MiB anonymous peak, 2026-12-10), not yet on a
  full job with model calls and the review's frame gates; recheck the peak after the first real jobs.
- `CUTROOM_VOICE_MODELS` is the bake-off's passing models (cutroom-v2#96, D-462).
