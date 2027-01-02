# Producing Scrolls

Scrolls are produced by `content.produce-scroll` jobs on the worker. The pipeline and the reasons for
its shape are in `packages/backend/src/modules/content/production/README.md`. Two things send jobs:
Quartermaster, when a person's request needs content that does not exist, and the operator, to seed the
library.

## Run it

The operator commands refuse every world except `local`, `ci`, `dev` and `stage`, before they touch the
database or the provider. The production root `scroll-supply` must be enabled in the database
(`reasoning.production_scopes`, generation 1) and in the worker's environment.

```sh
# worker environment (names only; the key stays in the process environment, never on a command line)
KS_WORLD=dev DATABASE_URL=… MINIMAX_API_KEY=…
KS_REASONING_PROVIDER=minimax KS_REASONING_PRODUCTION_ENABLED=1
KS_MINIMAX_MODEL=MiniMax-M3.1-Flash          # the default for every role
KS_MINIMAX_REQUEST_TIMEOUT_MS=300000         # the largest accepted; a writer request takes up to ~2 minutes
KS_SCROLL_PRODUCTION_GENERATION=1            # must match the database root
KS_REASONING_PRODUCTION_REQUESTS_PER_DAY=200 # the production scope's own caps (the defaults; dev sets 400 and 6000000, D-453)
KS_REASONING_PRODUCTION_TOKENS_PER_DAY=3000000
KS_REASONING_STORY_REQUESTS_PER_DAY=… KS_REASONING_STORY_TOKENS_PER_DAY=…   # API and worker: the budget of stories (D-526); without it nothing is ordered and queued jobs wait
KS_LIVE_PICTURE_CHROME_PATH=… KS_LIVE_PICTURE_FONT_DIR=…   # API (the font folder) and worker: the Chrome and the two fonts that draw a story's pictures for the check
KS_SUPPLY_CREATE_DAILY_CAP=10                # API and worker: productions people's requests may start per day
KS_SUPPLY_PLANNER_CREATE_DAILY_CAP=5         # API and worker: the part the Planner's demand may use (default 5)
KS_SUPPLY_GROWTH_DAILY_CAP=10                # API and worker: new Scrolls from stored recipes per day, held for a read (default 10; D-412)

# seed the library through the same jobs Quartermaster sends (the worker runs them)
node dist/operator.js content production-status [--only seasons,tides]
node dist/operator.js content produce-library --dry-run [--only seasons,tides]
node dist/operator.js content produce-library [--only seasons,tides]

# recipes stored in the database (D-412): propose them, list them, make them (see "New recipes for planets that exist")
node dist/operator.js content propose-recipes --topic earth.tides --dry-run
node dist/operator.js content propose-recipes --topic earth.tides [--facet earth.tides.<facet>] [--retry 1]
node dist/operator.js content recipes [--status checked|queued|produced|retired]

# new topics under existing systems (D-422): the candidate pages code found, and a model's placement of one (see "New topics grow from pages the library trusts")
node dist/operator.js content topic-candidates [--status pending|eligible|rejected|proposed|refused|admitted|blocked_unknown]
node dist/operator.js content propose-topic --page https://en.wikipedia.org/wiki/<candidate page> --dry-run
node dist/operator.js content propose-topic --page https://en.wikipedia.org/wiki/<candidate page>
node dist/operator.js content topic approve --topic <topic id>
node dist/operator.js content topic reject --topic <topic id>
node dist/operator.js content produce-library --only gen-<key> --dry-run

# new research pages for a planet by web search (#895; off unless KS_RESEARCH_SEARCH_ENABLED=1 and a daily cap above 0; see "Finding new pages by web search")
node dist/operator.js content find-pages --topic earth.tides [--facet earth.tides.<facet>] --dry-run
node dist/operator.js content find-pages --topic earth.tides [--facet earth.tides.<facet>]
node dist/operator.js content search-ledger [--day YYYY-MM-DD] [--state reserved|ok|failed|unknown|written_off] [--limit 100]
node dist/operator.js content search-settle --id <search id> --reason "<text>"

# the topic catalogue as data (D-419): import the library plan as the next release, make topics with released supply servable (see "The topic catalogue")
node dist/operator.js content catalogue sync --dry-run
node dist/operator.js content catalogue sync
node dist/operator.js content catalogue status

# make another take of a Scroll that is already served (stored held; see "Running a library wave")
node dist/operator.js content regenerate --only seasons,seasons-hemispheres --dry-run
node dist/operator.js content regenerate --only seasons,seasons-hemispheres

# make one story in this shell, up to an hour; it needs the worker's settings for stories (below)
node dist/operator.js content produce-scroll --topic seasons --dry-run
node dist/operator.js content produce-scroll --topic seasons [--take 2]
node dist/operator.js content produce-scroll --topic seasons --resume   # goes on after a crash, a spent budget or a lost connection
```

**Every recipe asks for a story, `scroll-document.v4` (D-526).** A recipe whose Scroll is of an older format reads as one that has to be made:
`produce-library`, the growth of the library and Create all order a story for it, and the old Scroll is served until a person releases the new
one. So `produce-library` without `--only` orders the whole library. Look at `--dry-run` and at the budget first: one story asks 30 to 80
questions.

A job goes on where the last delivery stopped and pays for no answer twice. If the worker is stopped **while a question is being answered**, that
answer is lost and may have been paid: the ledger never sends it again, and the recipe reads `stopped`. `reasoning unknown` lists it, and
`reasoning write-off` settles it.

`produce-library` sends a job for every recipe that needs one and prints what it queued
(`queued`), what was already queued or running (`alreadyQueued`), the recipes it takes again after a
rejection (`retaking`) and the ones with nothing left to do (`skipped`, with `published` or `stopped`).
A recipe whose job is still running is sent again on purpose: that resumes a run a crash or a spent
budget left open. It is safe to run it again at any time.

`production-status` lists every recipe with its standing: `not_started`, `running`, `published`, `held`
(a Scroll was produced and waits for you to read and release it, see "The review gate"),
`retryable` (every take so far was rejected and another may start) or `stopped` (an attempt of unknown
outcome, or all three takes used), the latest job state, how many takes exist, the Scroll's asset and
revision once admitted (`heldRevision` while it is held), and the paid attempts so far.
It also shows `regeneration` (`not_published`, `available`, `running`, `held`, `spent`, `stopped`) and `takesLeft` (takes unused at this
production version).

### Takes

A rejected recipe can be taken again, at most three times in all, because a rejected job is final for its
take. Take 2 or 3 starts only when every earlier take was rejected: never after a published job or an
unknown attempt. The one exception is `content regenerate` (below), which makes another take of a recipe whose Scroll an operator released.
Each take is a new business run, so nothing an earlier take sent is sent again. The takes are counted for each production version, so the takes
of the older writers do not count for a story.
`produce-library` and Quartermaster send the next take by themselves. Check `reasoning unknown` before
deciding what to do about a `stopped` recipe: it needs an operator, not another take. A Scroll that an
operator rejected at the review gate counts as a rejected take; one still held does not, so no new take starts
until it is released or rejected.

### Caps and pauses

The production scope has its own daily caps (`KS_REASONING_PRODUCTION_*`, above), larger than the
per-person ones, because seeding the library takes about 70 writer requests and 1.4M tokens. The global
and role caps still apply. When a cap or the provider's quota (`KS_MINIMAX_QUOTA_FLOOR_PERCENT`, default
25) is used up, a run **pauses** (`outcome: paused`): nothing is sent and the job stays open, and the worker
goes on with it after the window or the UTC day resets.

A run also pauses when the provider is away: a question that fails is asked again after 20 seconds and after two minutes, and when the third try
fails too the job waits with every answer it has (the code is the provider's, `HTTP_503` or `NOT_CONNECTED_...`). A refusal of the question itself
(`HTTP_400`, `HTTP_413`, `HTTP_422`) ends the take, and a second lost answer to one question stops the recipe as `unknown`.

A paused job is not lost, and neither is one whose worker died. The ten-minute pass `content.sweep-release-policy` sends up to ten open
stories again, oldest first, as long as the day has room for a question (`content.open_takes_resent`). One that is still open after a week is
left for you: look at its code, then `content produce-scroll --topic <key> --resume`. A person who asks for the
same Scroll joins the group, and a join sends the group's job again (same identity, so a queued job is
never doubled). That also revives a job the queue dead-lettered. A question that could not be sent four times
goes on under a run of its own, so a story that pauses again and again is not refused for it.

### Research that is down

A failed fetch (`dns_timeout`, `request_timeout`, `network_failed`, `http_refused`, or an unclassified error)
is a blip, not a verdict about the sources. The job stays at its research step, no take is spent, the
delivery fails and the queue retries it (two retries). Only a verdict ends a take: `soft_404`, a refused
host, an unusable page, or a rejected answer.

### Asks left open from before Create

Asks that were open when Create arrived have no resolver job and may stand on a group that commissioned
nothing. The recovery command sends one resolver job for each open ask. The resolver then commissions the
group (or joins one that has work behind it), binds content that exists, or closes the ask honestly:

```sh
node dist/operator.js supply recover-open-demand --dry-run   # counts open asks by state, sends nothing
node dist/operator.js supply recover-open-demand             # one job per open ask
```

It prints `open` (by state), `queued` and `alreadyQueued`. Running it again sends nothing new while the
earlier jobs are retained. It calls no provider; the productions it leads to run under the caps above.

### Planned demand that lost its resolver

The Planner's demand (`deferred` rows of origin `planner`) is closed by its resolver at the 30-minute limit. A row still
open ten minutes past it has lost its resolver (a poll chain dead-lettered, a worker down): the next plan that asks for the
same brief closes it, and for a planet no plan asks about again this command does:

```sh
node dist/operator.js supply expire-stale-planned-demand --dry-run            # counts the stale rows, sends nothing
node dist/operator.js supply expire-stale-planned-demand --limit 100           # one resolver job for each, oldest first
```

It prints `stale`, `queued`, `alreadyQueued` and `more` (run it again when `more` is true). Running it twice on one day
sends nothing new. The resolver closes each row as `could_not_prepare` under the person's own scope and commissions
nothing for demand this old; the command itself calls no provider and changes no row. What became of the Planner's
opportunities (reused, commissioned, not commissioned and why, expired) is counted in `ops.planned_demand_outcomes` and
shown under "Planner demand" in panel 3 of the Operator screen.

### Who may start a production

Create has two daily counts, so the Planner cannot use what a person's own ask needs. People's asks use
`KS_SUPPLY_CREATE_DAILY_CAP`. The Planner's demand uses `KS_SUPPLY_PLANNER_CREATE_DAILY_CAP` (default 5),
and its effective value is never above the people's cap: setting the people's cap to 0 turns Create off
for both. A person may also have at most 10 asks open at once (a fixed limit; it bounds the polling work),
and an ask still open after 30 minutes reads as `could_not_prepare`, even if no job ever closed it.
Planned demand only ever binds to a Scroll the person has not met.

`--topic` takes a recipe key of the library plan, the record keys in
`packages/backend/src/modules/content/domain/library/` (one file per topic system). An unknown key
is refused before any database or provider work. A published Scroll gets its planet and facet
coverage from its recipe in the same transaction (D-033).

After editing the plan (a facet or planet added or reworded), decide coverage again for Scrolls that
are already published, and for the Reels made from an approved script (a Reel's coverage is decided at
its publication too, D-421). It is idempotent and appends corrected heads only where the decision changed.
After the release that gave Reels coverage, run it once: the Reels already published get their first head, and
the readers of their units are marked for another look at their places.

```sh
node dist/operator.js content readmit-coverage --dry-run
node dist/operator.js content readmit-coverage
```

## Series and related moves

The plan also declares which published Scrolls form a series (Part tabs) and which are related
perspectives (dashed Related tab), in `domain/library/continuity.ts`, by recipe key (D-059). Nothing
else makes these links, so Explore shows no Part or Related tab until this command has run. Run it
after a batch has published:

```sh
node dist/operator.js content admit-continuity --dry-run
node dist/operator.js content admit-continuity
```

It resolves each key to the Scroll admitted now and prints what it admitted, what was already there
(`seriesUnchanged`, `linksUnchanged`) and what it skipped because a Scroll is not published yet
(`seriesSkipped` names the missing recipes; a series is admitted whole or not at all, `relatedSkipped`
names the move). Run it again after more Scrolls publish: it adds only what is new and a second run
changes nothing. A recipe republished as a new revision gets a new series revision and replacement
links; the old rows stay as inactive history. It touches the shared database only: no provider, no
person's data.

Before a batch, check that every research page of the plan is still accepted by the fetcher and
yields a usable passage pool (it fetches slowly, about three seconds a page, because Wikipedia
rate-limits bursts):

```sh
pnpm build
node scripts/check-library-sources.mjs [--only seasons,tides]
```

A refusal ends the take; a spent budget or quota pauses it; an unknown outcome halts the recipe.
Output is one JSON line with IDs, outcome codes, attempt states and token counts; never prompts,
drafts or page text. A rerun of a finished take reports its stored outcome. A new recipe version
(`STORY_PRODUCTION_VERSION`) is a new job; an old terminal job is never edited or resumed. No
provider call runs from CI. Never place keys on a command line, in logs, reports or artifacts.

`--resume` continues an unfinished job with its frozen research and the same writer run. It never
resends an attempt whose outcome is unknown: if a process may still be running, let it finish first,
then inspect with `reasoning unknown` and write the attempt off only when sure.

## When a Scroll is refused

```sh
node dist/operator.js reasoning rejected                    # newest first: attempt, step, verdict, number of findings
node dist/operator.js reasoning rejected --attempt <uuid>   # the redacted answer text and the validator's findings
```

Each refused answer of a production attempt is kept for 30 days, redacted and cut at 64 KiB, with
the same fixed findings the repair request carried (`blocks[7]: copied_passage`, …). The text is
the model's own writing about public sources; read it from an operator shell, never paste it into
an issue or a pull request. `reasoning purge-expired` removes expired ones on demand.

Usual findings and what they mean:

| Finding | Meaning |
|---|---|
| `copied_passage` | Nine words in a row match a source passage. The repair is told, for each block, the passage words it copied (at most six runs of twenty words, `<repair-notes>`, D-294). |
| `authoring_number_not_in_evidence` | A figure (or a plotted chart value) is in no passage the block cites. |
| `too_big` / `too_small` at a field | A length limit; the finding names the field and the limit. |
| `OUTPUT_NOT_ONE_JSON_OBJECT` | The reply is not one JSON object; the detail says where it stopped being JSON. |
| `OUTPUT_TRUNCATED` | The reply hit the token ceiling, usually because the model thought too long. |
| `reading_length_out_of_brief` | Under two or over eight minutes of reading. |
| `MODEL_MISMATCH` (attempt code) | The route answered with another model than the configured one. |

## Producing a story (D-526)

Every recipe is made as a story (`scroll-document.v4`), whoever orders it: the operator, Create, the gap loop or the daily growth. A recipe says what the Scroll is
about and nothing of its form. One whose Scroll is still in an older form keeps serving it and shows as `not_started` until a person releases the story.

The world needs a story budget and the fonts of the drawings (`runtime-configuration.md`). Without them nothing is ordered, and a job that was already queued waits in the queue until they are set.

```sh
node dist/operator.js content produce-library --dry-run --only <recipe key,…>   # wouldQueue, and what is skipped with its reason
node dist/operator.js content produce-library --only <recipe key,…>             # without --only it orders every recipe that has no story
node dist/operator.js content production-status --only <recipe key,…>           # held = waiting for you; running; retryable = the next take may start; stopped
node dist/operator.js content review-show --asset <asset id> --sources          # the Scroll with the passages each paragraph cites, and what the picture check said
node dist/operator.js content release --asset <asset id> --revision <n>         # or reject, with a reason
```

One recipe in this shell is `content produce-scroll --topic <key> [--take <n>] [--resume]`. A story takes from a quarter of an hour to an hour and asks 40 to 150 questions. A
story is never released by the release policy. Releasing it retires the older Scrolls of its asset and joins it to its series and its coverage.

What to read for: whether each paragraph says what its passages say, whether the pictures show what the paragraph tells, and whether it is a true story and not a list.

## Carrying in a story that was finished elsewhere (D-538)

A story finished outside of the world, in a `carried-story.v1` file, goes into the library without a model being asked. It is stored **held**, and only `content release` serves it.

```sh
node dist/operator.js content carry-story <file> --dry-run       # the same checks and the same storing, and nothing is kept
node dist/operator.js content carry-story <file>                 # carried: held for review, with its asset id and revision
node dist/operator.js content carry-story <file> --with-doubts   # also when a picture was called false or unreadable, or was never judged
```

It uses the shared database only and prints one line of JSON. Exit status is 0 for `carried`, `would_carry` and `already_carried` (the same file again changes nothing), and 2 for `refused`, with its codes:

| Code | Meaning |
|---|---|
| `file_unreadable`, `file_invalid:<where>` | No JSON, or not a carried story. |
| `unknown_recipe`, `pages_of_another_recipe` | No recipe of this world has the key (or it was retired), or the recipe asks for other pages than the ones that were read. |
| `production_version_refused` | It was made by the steps of another production version. |
| `research_integrity`, `evidence_insufficient` | A page is not what was read, or holds too little. |
| `story_facts:<where>` | A figure, a copied run of words or a quotation that the cited passages do not bear out. |
| `scroll_invalid:<where>` and other codes with a place | The document or its pictures break a rule of the format. |
| `picture_false:<p>`, `picture_unreadable:<p>`, `picture_unchecked:<p>` | Look at the picture of that paragraph first; `--with-doubts` takes it as it is. |
| `share_picture_refused` | The picture for links is no JPEG of 1200 by 630. |
| `recipe_has_story`, `recipe_waits_for_review`, `recipe_in_production` | The recipe has a story, or one on its way. |
| `topic_retired`, `recipe_stopped` and other reasons of `production-status` | The recipe takes no story any more. |
| `asset_withdrawn`, `asset_conflict` | The Scroll of the recipe was withdrawn, or is not what the next revision needs. |
| `attribution_conflict`, `coverage_…` | It cannot be given its topic or its coverage. |

The file is taken at its word for who made the story and for what models said of its facts and pictures. Read it at the gate as any other. The release policy never releases it by itself.

## The review gate (S-1e, D-138)

Every Scroll of the library gets a factual read by a person before anyone is served it (D-123). The gate is that read, however the job was sent: the operator's library run, `produce-scroll`, Create or a retry. It shows stories only: a Scroll of an older format that was still held is not listed and cannot be released.

**What held means.** The revision is stored, with its provenance, topic and coverage. It is not the asset's current revision, so discovery, Explore, series and related moves, the Universe's regions, sharing, saved items and opening a Scroll do not see it. A Scroll that already serves an earlier revision keeps serving it. A brand-new asset stays `held` and cannot be opened. `production-status` shows the recipe as `held` (with `heldRevision`), never `published`. `produce-library` skips a held recipe.

```sh
node dist/operator.js content review-list [--all]    # held revisions: recipe, revision, title, words, minutes, coverage. --all adds released and rejected, with who and when
node dist/operator.js content review-show --asset <asset id> [--revision <n>] [--sources]   # the Scroll as plain text, to read on the server
node dist/operator.js content release --asset <asset id> --revision <n>                      # serve exactly this revision
node dist/operator.js content reject  --asset <asset id> --revision <n> --reason "<why>"      # keep it out, free the next take
```

All four refuse worlds other than `local`, `ci`, `dev` and `stage`, use the shared database only, and call no provider. `review-list` prints one JSON line with titles and counts, never body text. `review-show` prints the text to the terminal and nowhere else: do not paste it into an issue or a pull request. `--sources` adds, under each paragraph, the exact source passages it cites, and the pages at the end, so a statement can be checked against its source. `release` and `reject` record who ran them (`cli:<your user>`) and when, write a `content.review_decided` line to the event log on stderr (recipe key, outcome, revision, a refusal's code; no text), and are safe to repeat: a second `release` answers `already_released`, a second `reject` answers `already_rejected` and keeps the first reason. Exit status is 0 for a decision or a repeat and 2 for a refusal (`not_under_review`, `revision_rejected`, `revision_released`, `not_newer_than_served`, `asset_withdrawn`, `reason_invalid`).

### Reviewing in the app (#780)

On `dev` and `stage` an operator can do the same read in the app instead of a terminal. Sign in with an operator account (`KS_OPERATOR_ACCOUNTS`), open `/operator`, and press **Review held Scrolls** (`/operator/review`).

1. The list shows every held revision, oldest first: title, topic, recipe, when it was held, and whether coverage is mapped. **Refresh** reads it again.
2. Open one. You see its **cover** as Explore draws it. Press **Read** to open the Scroll as a reader gets it. **Sources** puts, under each paragraph, the passages it cites word for word with the title of their page.
3. At the end of the essay, **Release** and **Reject** each ask once, in the page. Reject needs a reason (up to 500 characters). Both call the same review gate as `content release` and `content reject`: idempotent, one transaction under the asset's lock. After a decision the app returns to the list. If the gate refuses (for example `coverage_missing`: a Scroll cannot be released until its coverage is mapped), the page says why in words and stays.

Only an operator account sees any of it, and only in an operator world (`dev`, `stage`, `ci`, `local`, as the CLI): in `live` every route answers not found even to an address in `KS_OPERATOR_ACCOUNTS`. Anyone else, and a revision that is no longer held, gets the same "This page isn't here". A decision made in the app records `app:` and a short fingerprint of your account id as who decided it, never your address.  After a release, run `content admit-continuity` and `content readmit-coverage` as before: the app does not run them.

### If you reject

`reject` keeps the revision stored and unserved for good (it is never released), leaves the earlier revision served if there is one, and spends that take. `production-status` then shows the recipe `retryable` and `produce-library --only <key>` queues the next take, which writes a new revision (the next number). A recipe has three takes in all. If you reject all three, the recipe is `stopped`: the brief or the pages need a change in the plan, which is a code change and a new production version, so stop and say so in the issue. Tell the next person why in the reason (500 characters, plain words); `review-list --all` shows it with who and when.

Nothing in the gate edits a revision: a Scroll is released as it was read. To correct a wording, reject and produce again.

## The topic catalogue (#674, slice 2.1, D-419)

Systems, planets and facets live in Postgres as numbered, append-only releases, so adding a topic needs no deploy of the code that reads it. The library
plan in TypeScript is still where an author writes them, and the first release is exactly that plan.

1. **Edit the plan** (`content/domain/library/*.ts`): add a planet with at least two facets, or a facet after the others, or change a meaning. A meaning
   that only rewords the old one lists the old text in `sameMeaningAs` of the same node (certificates decided against it stay valid); leave it out for a
   change of meaning. A new system may leave out its `sceneFamily` and `haze`.
2. **Preview.** `content catalogue sync --dry-run` prints the release it would make (counts, codes, how many nodes the plan no longer names) and writes nothing.
3. **Import.** `content catalogue sync` appends the release (the plan's changes, in as many releases as the 20,000-node limit needs) and then makes servable the
   topics whose supply has been released. Running it again makes nothing. Any refusal (an id taken, a parent missing, a duplicate label, a meaning out of
   bounds, a topic with fewer than two facets, a changed silhouette or haze) writes nothing and prints its code and the node.
4. **A new topic is invisible** to readers (not offered, not matched to a request, not a room) until the library has released three
   explanations over two of its facets. Write for it as for any planet (`content propose-recipes --topic <new planet>`, `content produce-library --only gen-<key>`,
   `content review-list`, `content release`); `showServableTopics` runs in the gap scan's every pass and in `content catalogue sync`, and makes the topic
   servable in a release of its own (`source` `visibility`).
5. **After a change of meaning**, run `content readmit-coverage [--dry-run]` to decide coverage again for the published Scrolls. A release changes
   only the digest, not any certificate: nothing needs doing after adding a topic.

`content catalogue status` prints the release, its digest and the counts of systems, planets, facets, servable planets, planets waiting for supply and, of those, the ones that grew and wait for your approval (`awaitingApproval`). A release is never
undone: a node is retired by a later release, never deleted, and its id is never reused. Nothing here calls a provider.

## New recipes for planets that exist (#674, slice 2.2, D-412)

Recipes can live in the database, and the system proposes new ones for the planets and facets the library already has. It makes no
planet, facet or system. A stored recipe says what a Scroll is
about (a title, a facet, a brief that names a person, a thing or a place, and pages) and nothing of its form (D-526). Its Scroll is made as every other and held for your read. The flow:

1. **Propose.** `content propose-recipes --topic <planet id> [--facet <facet id>] [--retry <1-2>]` asks the model once (and repairs once) and stores the
   drafts code accepts as `checked` recipes. It sends no production job. `--dry-run` prints the counts of what it would send and calls no provider. It needs
   pages code already holds: a planet none of whose recipes was ever produced has none, and the command says `no_candidate_pages` without a request. The
   same request on the same UTC day reaches the same run and pays nothing again, even after other recipes were stored in between (the first delivery froze
   its context). Another day or another facet is a new request.
   The result lists the accepted recipes (key, facet, title, passage pool) and a count of refusals by code: `title_shape`, `brief_shape`,
   `text_has_address`, `text_has_markup`, `brief_names_block` (a quiz or something interactive named in the brief), `facet_unknown`, `facet_not_requested`, `pages_duplicate`, `page_not_candidate`,
   `page_refused`, `pool_too_small`, `near_duplicate` (the same words, or the same facet on the same pages in other words), `identity_taken`. A refusal
   is a verdict on the draft, never a reason to loosen a check. The checks run again where the recipes are stored, under a lock for the planet, so
   two operators proposing at once cannot store the same angle.
   If a run ended without recipes, the same request says `closed_failed` (the model answered nothing code accepted, or its answer was invalid, or the
   provider refused) and gives `nextRetry`: ask again the same day with `--retry <n>`, at most twice. A `failed` result with `closed: false` (an attempt
   of unknown outcome, a refusal of the harness, a switched-off scope) leaves its run open: running the same command again resumes it and never resends
   an attempt that may have been sent. Write off an unknown attempt with `reasoning write-off` as for any other run.
2. **List.** `content recipes [--status]` shows each stored recipe with its planet, facet, status, page count and pool. It shows no brief and no page address.
3. **Produce.** Either wait for a reader's ask or the Planner's demand for the planet (Create may choose a stored recipe within
   `KS_SUPPLY_GROWTH_DAILY_CAP`, default 10 a day, counted apart from the people's and the Planner's caps), or send the job yourself with
   `content produce-library --only <key>` (or `content produce-scroll --topic <key>`). Your own runs are not capped, as before. Six paid requests at most a take,
   three takes at most, like any library recipe.
4. **Read and release.** `content review-list` shows the held Scroll with its recipe key; `content review-show --asset <id>` and `content release` or
   `content reject` are as in "The review gate" above. After a release, `content admit-continuity` and `content readmit-coverage` as before.
5. **Retire.** `content recipe retire --key <key> --reason "<why>"` retires one stored recipe by hand (D-482): it is never chosen again, no take of it starts and a job already queued for it ends without research or a model request. The reason is kept and shown by `content recipes`; its Scroll, if it has one, is left as it is. A recipe of the library plan is edited in code instead. A recipe whose three takes were all rejected is `stopped` and never chosen again. **A topic you turn down** (`content topic reject`) stops its recipes the same way: the ones not yet served, held or being written are `stopped` with `stoppedBy: topic_retired` in `content production-status` and `content recipes`, and a queued job for one ends as `rejected` with the code `topic_retired`, before any model request.

A reader's ask closes `could_not_prepare` once its stored recipe's Scroll is held, and can be tried again after the release (D-410).

## The library notices where it runs out (#674, slice 3.1, D-414)

The gap loop proposes new recipes by itself where readers are running out of content, within the day's budget. It makes no planet, facet or system, and
it releases nothing: every Scroll it makes is held for your read like any library Scroll, so **your review is the one gate and the slow step**. It is
**off in every world** until `KS_SUPPLY_GROWTH_ENABLED=1` on the API and the worker (on for dev since #895, D-453); the brief job also needs
`KS_REASONING_PRODUCTION_ENABLED=1` on the worker. To stop it, set the switch to `0` and restart: no signal is recorded, nothing is scanned, no model is asked
and no job is sent. `KS_SUPPLY_GROWTH_DAILY_CAP` (default 10) is the day's limit on new Scrolls from stored recipes, the same cap `content propose-recipes`' flow
uses; `KS_SUPPLY_GAP_DEPTH_TARGET` (default 6; dev sets 3 until web search finds topics new pages, D-454) is how many released explanations a planet should have before it stops counting as shallow.

1. **See the gaps.** `supply gaps [--status open|briefed|commissioned|closed|rejected|blocked_unknown]` prints the counts by status and kind, then the gaps,
   most pressing first: kind (`thin_planet`, `empty_facet`, `shallow_planet`, `demand`), planet, facet, priority, readers (reader-days over the last
   14 days), attempts, a reason code and how many recipes. It prints codes and catalogue ids only. `ops.supply_gaps` is the same data for a query.
2. **Read what it made.** A gap goes `open`, then `briefed` (recipes stored), then `commissioned` (production sent) as the job works through it, at most three gaps
   and one for each planet in a pass (twice an hour). Its Scrolls appear in `content review-list` as held, with their recipe keys, like any other.
   `content review-show`, `content release` and `content reject` are as in "The review gate" above. When you release a Scroll, the next scan (every fifteen minutes)
   closes the gap as `released`, and opens a fresh one if the planet is still thin. **A rejected take does not strand the gap**: when you reject a Scroll
   and its recipe may be taken again, and nothing else of the gap is running or held for your read, the scan puts the gap back to `briefed` and the loop
   commissions that same stored recipe again under the growth cap (another take, no model call); when every recipe ended for good the gap goes back to `open`
   and the model is asked for new recipes. Each of these counts a failed production round on the gap (`rounds` in `supply gaps`), and at
   `KS_SUPPLY_GAP_MAX_ROUNDS` (default 3) the gap is rejected as `production_rejected` and not tried again, so reject for a reason, not for taste.
3. **The loop's brake.** It does not pile work on your read: a planet with three recipes running or held, or a facet with one, is only noted as
   `commissioned` and nothing is spent. It proposes only while the growth cap leaves room to produce what comes back, and the day's proposing attempts stay
   below the cap. A planet that holds no page yet (none of its recipes was ever produced) is rejected at once as `no_candidate_pages`, at no cost, and looked
   at again after seven days: produce its first recipe by hand (`content produce-library --only <key>`) to let the loop take over.
4. **A rejected gap.** After two attempts that stored nothing, a gap is `rejected` with the reason (`nothing_accepted`, `model_failed`, `closed`). It opens
   again only when readers point to the same planet or facet after seven days. A planet or facet the catalogue no longer holds is never opened again.
5. **A blocked gap** (`blocked_unknown`). Its proposing attempt has an unknown outcome (the worker stopped while the request was out, or the harness refused after
   dispatch): the loop never sends it again. Find the attempt with `reasoning unknown` and write it off with `reasoning write-off --attempt <uuid> --reason <text>`
   as for any other unknown attempt (the write-off settles the ledger's liability; it does not reopen the gap). The gap stays blocked while its hole remains, so the
   loop never tries that hole again on its own; the scan closes it once the hole fills (say, when you produce and release a Scroll for it by hand). To let the loop
   try again, or to end it, use `supply gaps settle --key <the gap's 64-character key> [--reopen | --close]` after the write-off: it refuses, and says why, while the
   attempt is still reserved, dispatched or unknown in the ledger, for a gap that is not blocked, and for one that names no run (`supply gaps settle --key <hex>` with
   neither flag only reports whether the ledger is settled). `--reopen` counts the blocked attempt as a failed one, so the next request is a new one.
6. **Cost.** At most one model request and one repair for each proposing attempt, on the production harness and its attempt ledger, counted against the
   production caps. Two passes never overlap (the second does nothing while the first holds its lock), and a test account's reading is never counted. A redelivered job or a restarted worker repeats nothing that was paid: the gap pins the UTC day of its attempt and the same request is
   answered by the ledger, even after midnight.

## New topics grow from pages the library trusts (#674, slice 3.4, D-422)

Topics can grow under the systems that exist, with no engineer choosing them. Code finds the candidate pages, a model places one and names its facets, code admits it
or not, and the topic then waits, **invisible to readers**, for the same supply every new topic waits for: three explanations over two of its facets, released by you.
It makes no system (new systems are the owner's), serves nothing and releases nothing: every Scroll written for it is held for your read like any other, and **a topic that grew is not servable until you approve it** (step 2), however much supply it has. It is **off in
every world** until `KS_SUPPLY_GROWTH_ENABLED=1` **and** `KS_TOPIC_GROWTH_ENABLED=1` on the worker (and `KS_REASONING_PRODUCTION_ENABLED=1`); it is on for dev since #895 (D-453). Set either to
`0` and restart to stop it: no page is read, no model is asked, nothing is written. The research host list stays a human decision (`research/public-pages.ts`): growth fetches
nothing from a host that is not on it.

1. **See the candidates.** `content topic-candidates [--status ...]` prints the counts by status and the candidates, newest first: the page's address, its host, the status
   (`pending` found but not read, `eligible` read and fit, `rejected` with the code why, `proposed` a run in flight, `refused` with the code why, `admitted` with the topic made,
   `blocked_unknown`), the verdict code, how many attempts, and for an admitted one the topic's label, its facets' labels and whether it is servable yet. Rejection codes:
   `not_an_article`, `disambiguation`, `list_page`, `stub`, `duplicate_topic`, `duplicate_page`, `recipe_page`, `page_unreachable` and `page_<the fetch's code>`.
2. **Approve each topic before it can be served.** The label, meaning and facets of an admitted topic are the model's words, and they reach readers when the topic becomes servable. Read them
   in `content topic-candidates --status admitted` (the topic's label and meaning, each facet's label and meaning, whether it is servable, and your decision, which starts `pending`).
   `content topic approve --topic <id>` records who approved and when, and makes the topic servable at once if the library has already released its three explanations over two facets; otherwise it becomes
   servable at the next gap scan after they are. `content topic reject --topic <id>` retires the topic and its facets by a release (its id is never reused) and its held Scrolls need never be released.
   Nothing, not the gap scan, `content catalogue sync` nor a release made by hand, can make an unapproved topic servable (`not_approved`). A decision is made once and cannot be taken back; rewording or merging
   a topic that grew is not built, so reject it and let the loop find the page again only if the owner wants that. Recipes and Scrolls for a topic you have not decided yet may be produced meanwhile (held, within the growth cap).
3. **Its recipes and Scrolls.** The gap scan sees an admitted topic as a `thin_planet` hole (`supply gaps`) and the brief job proposes its first recipes from the page it grew from,
   within the growth cap; or ask yourself: `content propose-recipes --topic <the new topic id>`. Then it is the flow in "New recipes for planets that exist" and "The review gate":
   `content produce-library --only gen-<key>`, `content review-list`, `content release`; at three released explanations over two facets the next gap scan makes the topic servable in a release of its own.
4. **Ask by hand.** `content propose-topic --page <the address of an eligible candidate> [--dry-run]` asks the model once (and repairs once) for that candidate (it refuses with `busy` while a scheduled pass holds the lock, and with `backed_off` for a candidate that failed or that no system had room for today); `--dry-run` prints the
   counts of what would be sent and calls no provider. The page must be one code found: an operator never names a page of their own. A candidate that is `blocked_unknown` had an attempt of unknown outcome
   (find it with `reasoning unknown` and write it off as for any unknown attempt); it is never asked again.
5. **The brake.** At most one proposal a pass (twice an hour); no new run once today's runs reached `KS_SUPPLY_GROWTH_DAILY_CAP` (default 10); none while as many topics wait for supply as that cap;
   none when every system holds `KS_TOPIC_GROWTH_MAX_PER_SYSTEM` topics (default 12, servable or not). A candidate is asked about twice at most, on different days, and a candidate whose attempt failed waits for the next UTC day. If the provider is down the role's failure brake (five failed runs a day) pauses the step and blocks no candidate. Each request is at
   most one model request and one repair on the production harness (background class), counted against the production caps; a redelivered job repeats nothing that was paid.

## Finding new pages by web search (#895, D-013)

Why. The gap loop writes more Scrolls for a planet that has few. It could only use pages that earlier jobs of that planet froze, and most planets have one or two. So its Scrolls
retold released ones. With web search it can find new pages. **A shallow planet is briefed only with a fresh page (D-458):** a planet that already meets the floors and only lacks depth is briefed only
when it has an eligible page that search found and no recipe of the planet uses (`freshPages` in `content find-pages --dry-run`). If a look finds none, the gap stays open, no attempt is used and nothing
is written; the worker logs `supply.gaps_briefed` with outcome `no_fresh_pages` and the count. It is looked at again on a later pass. Thin planets, empty facets and readers' demand are not held back. Where search is off, a shallow planet is briefed from the pages it has, as before.

The rules do not change:

- **Search never adds a host.** The host list stays a human decision in code (`infrastructure/research/public-pages.ts`). Every query is limited to hosts on that list with `site:`.
  A result off the list is dropped by code. Every result that is kept is fetched with the same fetch as any research page, and that fetch refuses an address off the list again.
- **A search snippet is never evidence.** Only a page that code fetched, counted and froze can be cited. No snippet or result text is stored.
- **It is off in every world.** It releases nothing. It only gives the brief role more pages to choose from. Every Scroll made from them is held for your read, as before.
- **It adds no model request.**

1. **What one run does.** For one planet it builds at most four queries from catalogue labels (`site:<host> <planet> [<facet>]`) on at most three hosts. Wikipedia is always one. The others
   are the hosts the planet's own recipes use, then its system's. It sends the queries one at a time. It keeps the results that are on the host list and name an article (not a
   namespace page, a disambiguation or a list). It drops what the planet already knows: a page a recipe names, a page a job froze, the page a topic grew from, a page an earlier
   search read. It fetches at most six of the rest and counts their evidence passages the way the writer is offered them. Each page is stored as a candidate: `eligible` (an article
   with at least 8 evidence passages, the topic-growth minimum) or `refused` with a code (`stub`, `list_page`, `disambiguation`, `not_an_article`, `redirected`, `page_<the fetch's code>`).
   A fetch that failed in a way that may pass (a timeout or reset, HTTP 408, 425, 429 or 5xx) stores nothing, so a later search reads that page again. A page that is gone (404, 410) is stored as refused.
   No search or fetch starts after 150 seconds.
2. **When the loop runs it.** In the brief pass, for a `shallow_planet` or an `empty_facet` gap, just before the pass asks the brief role (a shallow planet that still has no fresh page after the look is not asked: see "Why"). Only if the planet has no unused eligible page. Only once
   a UTC day for a planet. And not again for seven days after an answered look that stored no page, so a planet whose results are used up does not eat the day's cap. A search that failed, or whose outcome is unknown, is not a look: it never keeps a planet waiting. With search off, the pass is exactly what
   it was. It logs `content.pages_found`: the planet's id, searches sent, pages fetched, eligible, refused, and why it stopped early if it did. Counts only.
3. **What the brief role then sees.** At most eight candidate pages. The pages found by search that no recipe uses yet come first, newest first, each marked `new`. Then the older pages, the most
   used first. Code still refuses a draft whose page is not listed, whose pages give fewer than 6 passages, or that repeats a recipe (`page_not_candidate`, `pool_too_small`, `near_duplicate`).
   `content propose-recipes --topic <planet> --dry-run` shows `candidatePages` and, of them, `freshPages`.
4. **The ledger and the cap.** Every query is a row of `content.research_searches`. It is reserved in its own short transaction before the call and settled after it. The call runs outside any
   transaction. One attempt is one call, and nothing is retried. One query goes out at most once a UTC day. `KS_RESEARCH_SEARCH_DAILY_CAP` limits the day's rows: every state, the loop's and
   yours together. At the cap a run stops. A search that comes back as an error ends the searching of that run, and the pages already found are still read. A reservation that stands for
   30 minutes (the worker stopped) becomes `unknown`. Rows are kept 90 days.
5. **Read it.** `content search-ledger [--day] [--state] [--limit]` prints the counts by state and the rows, newest first: who asked (`gap_loop` or `operator`), planet, facet, host, state,
   outcome code, HTTP status, results and times. It has no query text and no result. The pages found are in `content.research_page_candidates`.
6. **An unknown search.** The request may have been served and a credit spent, but the answer never came. The query is not sent again that UTC day (the ledger's one-row-a-day rule is per day, so the next UTC day asks it as a new query). When you have looked (the provider's usage page), run
   `content search-settle --id <search id> --reason "<text>"`. It moves the row to `written_off` with who and why. It does not prove the provider did nothing.
7. **Install the key (the coordinator does this; nothing here prints it).** Put the key once in `/etc/knowscroll/secrets/shared/serper.env` as the single line `SERPER_API_KEY=<key>` (no `export` in front: systemd does not read it): root-owned, mode
   0600. Send it through stdin so it is never on a command line or in a log, for example
   `printf 'SERPER_API_KEY=%s\n' "$(security find-generic-password -s serper_api_key -w)" | ssh knowscroll-vps 'sudo install -m 0600 -o root -g root /dev/stdin /etc/knowscroll/secrets/shared/serper.env'`.
   The role checks the file's shape and prints only `ok` or `bad`.
8. **Turn it on for a world.** In `ops/vps/ansible/group_vars/all.yml` add the world to `ks_v2_research_search_worlds` and give it a cap in `ks_v2_research_search_daily_cap` (for example
   `{ dev: 20 }`). Run `ops/vps/ansible/run.sh --check --diff`, then `run.sh`, then restart `ks2-worker@<world>`. The role writes `KS_RESEARCH_SEARCH_ENABLED=1` and the cap into `<world>.v2.env`.
   It writes a drop-in `ks2-worker@<world>.service.d/serper.conf` that reads the key file. For a listed world it refuses to run when the file is missing or malformed.
   **The brief queue's claim also changes (deliberately, and only for a world that turns search on).** A look for pages comes first for each of the three gaps of a pass, so `supply.brief-gap` is
   declared with a claim of 2850 seconds instead of 2040. The migrate command declares it from the world's settings (`KS_RESEARCH_SEARCH_ENABLED=1` and a cap above 0, which the deploy tool already
   gives it), so it takes effect at the next deploy's migrate. Deploy once after turning search on. Until then a pass that ran longer than 34 minutes would be taken for lost and delivered again.
   Then check: `content find-pages --topic <planet> --dry-run` shows `enabled: true` when the shell has the same settings. Run one real `content find-pages --topic <planet>`, then
   `content search-ledger`. The endpoint, header, body and answer shape were confirmed by one real call the coordinator made on 9 Dec 2026; the first real `find-pages` run is the first run of this code against the provider. A real operator run needs the key in the shell too:
   `sudo sh -c 'set -a; . /etc/knowscroll/dev.v2.env; . /etc/knowscroll/secrets/v2-dev/database.env; . /etc/knowscroll/secrets/shared/serper.env; set +a; cd /srv/knowscroll/dev/current/worker && exec runuser -u ks2-dev -- /usr/bin/node dist/operator.js content find-pages --topic earth.tides'`.
9. **Stop it.** Set the cap to 0, or remove the world from the list, run the playbook and restart the worker. No search is sent, no page is fetched, no row is written, and the brief pass is
   what it was before search. Removing the world also removes the key drop-in. Pages already found stay candidates and are still listed to the brief role.
10. **The brake.** At most four queries and six fetches for a planet a UTC day. The daily cap over every search. At most three gaps a pass. The growth caps as before.

## Running a library wave (S-6a, S-6b, D-197 to D-199, D-217)

A wave is a set of recipes produced, read and released together, each series whole, each Scroll read by a person.

Size it first: a story asks 40 to 150 questions and takes from a quarter of an hour to an hour, and the budget of stories (`KS_REASONING_STORY_REQUESTS_PER_DAY`) and the five-hour MiniMax window decide how many recipes run before a pause.

The thirty-five recipes of D-199 go in four waves, one for each system. Every series is inside one wave, so each can be admitted whole once its parts are released.

| Wave | Recipes |
|---|---|
| Human body (9) | `cardiac-cycle,blood-pressure,oxygen-transport,action-potential,synapse-signalling,reflex-arc,innate-immunity,adaptive-immunity,immune-memory` |
| Computing (9) | `dns-lookup,https-handshake,web-caching,rendering-pipeline,event-loop,same-origin-policy,big-o-growth,hybrid-sorting,hash-tables` |
| Machine learning (12) | `attention-mechanism,attention-example,attention-limits,transformer-architecture,token-embeddings,next-token-generation,gradient-descent,training-by-example,overfitting,long-input-cost,mixture-of-experts,subword-tokens` |
| History (5) | `industrial-causes,steam-power,factory-system,industrial-towns,industrial-debate` |

The fifteen recipes of D-217 go in two more waves, again one system each and every series inside one wave:

| Wave | Recipes |
|---|---|
| Earth & sky (7) | `tides,tides-spring-neap,tides-coasts,greenhouse,greenhouse-radiation,greenhouse-balance,greenhouse-limits` |
| Space (8) | `stars-fusion,stars-lifecycle,stars-colour-brightness,exoplanet-transit,exoplanet-habitable-zone,black-hole-formation,black-hole-horizon,black-hole-evidence` |

```sh
# 0. The wave's recipes (a row of the table above).
WAVE=cardiac-cycle,blood-pressure,oxygen-transport,action-potential,synapse-signalling,reflex-arc,innate-immunity,adaptive-immunity,immune-memory

# 1. What would be queued. A recipe with only a Scroll of an older format shows as not started; nothing is sent.
node dist/operator.js content produce-library --dry-run --only $WAVE
# 2. Queue it. The dev worker runs the jobs: research, the steps of the story, and the hold.
node dist/operator.js content produce-library --only $WAVE
# 3. Watch. held = waiting for you; running = still at it; retryable = a take was refused (see "When a Scroll is refused");
#    stopped = no take can start. "paused" in the worker log means the budget or the window is spent: run step 2 again after it resets.
node dist/operator.js content production-status --only $WAVE
# 4. Read every held Scroll.
node dist/operator.js content review-list
node dist/operator.js content review-show --asset <asset id from review-list> --sources
# 5. Decide each revision.
node dist/operator.js content release --asset <asset id> --revision <n>
node dist/operator.js content reject  --asset <asset id> --revision <n> --reason "<why, in plain words>"
# 6. Once every part of a series is released, admit the series and the related moves, then decide coverage again.
node dist/operator.js content admit-continuity --dry-run
node dist/operator.js content admit-continuity
node dist/operator.js content readmit-coverage --dry-run
node dist/operator.js content readmit-coverage
```

A rejected take frees the next one: run step 2 again for the same recipes (it queues the next take of each `retryable` recipe). A recipe has three takes to a production version.

**Taking a released Scroll down.** `content withdraw` takes down any released Scroll, of any format, whoever released it. Without `--apply` it only says what it would do:

```sh
node dist/operator.js content withdraw --asset <asset id> --revision <n>           # would_withdraw, with its title and format
node dist/operator.js content withdraw --asset <asset id> --revision <n> --apply   # withdrawn; who and when go to content.release_withdrawals
```

What people read, kept and wrote about it stays, and so does the approval of its topic. A withdrawn asset takes no later revision: to put a new Scroll in the place of an old one, `regenerate` it and release the new one, and do not withdraw.

**Making a served Scroll again.** To replace a Scroll that is already served (a wrong answer found after release, a better writer), use `regenerate`. It sends the next take of a recipe whose Scroll is served, stores it held as the next revision, and leaves the served one serving until you release the new one:

```sh
node dist/operator.js content regenerate --only seasons,seasons-hemispheres --dry-run   # wouldQueue, resuming, skipped with the reason
node dist/operator.js content regenerate --only seasons,seasons-hemispheres
node dist/operator.js content production-status --only seasons,seasons-hemispheres      # regeneration: held once produced
```

`--only` is required (or `all-published`, every recipe whose Scroll is served). A recipe is skipped with its reason: `not_published` (use `produce-library`), `held` (release or reject the waiting revision first), `spent` (its three takes of this production version are used; a new writer version gives new ones, D-197), `stopped` (an attempt of unknown outcome: `reasoning unknown`). Then read, release or reject, and run `admit-continuity` and `readmit-coverage` again, as above.

## The release policy of held library Scrolls (#674 slice 3.3, D-418)

The review gate stays: a person reads every held Scroll until the owner decides otherwise. The release policy is the mechanism for a later step: a person approves a **topic** once, and a worker then releases a later Scroll of that topic by itself, when the Scroll is new, not sensitive, and **its own fact check ran at this build's version** (`FACT_CHECK_VERSION`, kept in the Scroll's evidence). It is built and **off in every world**: `KS_CONTENT_AUTO_RELEASE_ENABLED` defaults to `0`, and with it off the worker's release step (`content.sweep-release-policy`, every ten minutes) reads nothing and releases nothing. Approving a topic changes nothing by itself.

```sh
node dist/operator.js content policy status                          # counts only: switch and cap as this shell reads them, approvals, releases (today, in all, withdrawn), and for each held Scroll's hold code how many
node dist/operator.js content policy approve-topic --topic <topic id>  # approve a catalogue topic (earth.seasons); refuses a sensitive or unknown topic; records who and when
node dist/operator.js content policy revoke-topic --topic <topic id>   # take the approval back; Scrolls already released stay served
node dist/operator.js content policy withdraw --asset <asset id> --revision <n>   # withdraw a Scroll the policy released and revoke its topic, in one go
```

All four refuse worlds other than `local`, `ci`, `dev` and `stage`, use the shared database only and call no provider. `status` prints counts and codes only (no asset, topic or text), so it may be pasted into an issue. Read its `held.byReason` before switching anything on: it says for each held Scroll why the policy would not release it now.

| Hold code | Why it stays for a person |
|---|---|
| `replaces_served` | An earlier revision of the asset is served (a `content regenerate` take). The policy releases a new asset only. |
| `no_topic` | The revision has no single primary topic. |
| `sensitive` | The catalogue puts its topic in a sensitive category (all of Human body and History), its words match the data file (`domain/release-sensitive-data.ts`: medicine, health, law, finance, political or religious history, current events, safety, or a year from 2023 to 2100), the topic is not in the catalogue, or a raise was recorded against it. |
| `topic_not_approved` | No live approval of its topic. |
| `unreadable`, `unmapped` | The stored document does not read, or no coverage mapping is active at its head. |
| `facts_not_checked` | The evidence names no fact check of this build's version, or the story was carried in from a file (D-538). |
| `pictures_in_doubt` | Its own picture check found a picture false or unreadable, or more than two that add nothing; or nothing is stored about its pictures. |

**Turning it on is the owner's decision.** The steps are then: approve the first topics with `approve-topic`; set `KS_CONTENT_AUTO_RELEASE_ENABLED=1` (and, if five a day is wrong, `KS_CONTENT_AUTO_RELEASE_DAILY_CAP`) in the world's worker environment file and restart the worker; watch `content policy status` and the `content.release_policy_released` and `content.release_policy_swept` log lines. **Turning it off:** set the switch to `0` and restart the worker. A Scroll the policy released that should not have been: `withdraw` it (the asset stops being served everywhere, nobody can ask or get a quick answer from it any more, its topic's approval is revoked so nothing more of the topic is released unread, and who withdrew it and when is kept in `content.release_withdrawals`). `withdraw` leaves a Scroll you released yourself alone.

A policy release is recorded in `content.revision_reviews` with `decided_by = policy:approved-topic-facts-checked.v1` (releases of the older rules were recorded as `policy:approved-topic-supported.v1` and `.v2`); `review-list --all` shows it.

## Facts about the model

`MiniMax-M3.1-Flash` thinks before it answers and refuses `thinking: disabled`; thinking tokens
count against `max_tokens`. Without a hint it can think for the whole budget and never answer, so
the writer asks for `medium` effort and a 16,000-token ceiling. Its replies are plain text JSON.
Unknown model names are silently served by another model; the adapter checks the reply's `model`.
Quota: `GET https://www.minimax.io/v1/token_plan/remains`, entry `general`.

## Research

Policy `public-research.v1`: individually reviewed HTTPS hosts, default port, no URL
credentials/query/hash, no cookies, manual redirects (at most three) with every URL and DNS answer
rechecked, public addresses only, identity encoding only, at most 2 MiB of HTML, bounded plain-text
extraction, soft-404 refusal. Code chooses the pages; the model never does. Snapshots stay private
in the nonpersonal production row.

## Evidence for acceptance

Label what a result is: source inspection, CI fixture, real database, real provider, browser or
device, dev or stage deployment. A generated Scroll counts only after it is published through this
pipeline and read in the connected app; a fixture publication does not establish it. Human review
notes cover accuracy, clarity, unsupported inference and where an analogy
stops.
