# access

Feature control (D-522): which people have Reels, the Universe, Talk, threads and rooms. The module stores who has what and gives
one small answer for one person. Everything else in the product only reads that answer. It imports no feature module.

## The model

- **A feature** is one name in `FEATURE_NAMES` ([contracts/src/access.ts](../../../../contracts/src/access.ts)), with what it needs
  in `FEATURE_NEEDS`. Everything that is not in the list is always on.
- **It goes to** nobody, chosen groups, or everybody. The others see `coming` or `hidden`.
- **A person** is in any number of groups. `sightsOf` (contracts, pure) is the whole rule; the panel uses the same function to show
  what a group would see.
- **`admin`** is built in. It has everything by rule, so it is never stored as a group of a feature. The last admin cannot be removed.
- **A feature of the code without a row** goes to nobody and is hidden, so a new one is seen by admins only.

## Follow a save

1. The panel sends changes, each one thing with one new value, and the revision the admin saw.
2. `makeSaveAccess` ([application/save-access.ts](application/save-access.ts)) locks `access.head` and reads everything. Not an admin,
   or an older revision: it stops there, and the second answer has what others changed.
3. `planChanges` ([domain/changes.ts](domain/changes.ts), pure) works out the new state and exactly what is different, or why not.
4. `impactOf` ([application/sights.ts](application/sights.ts)) counts who gains and loses each feature, by asking the rule before and
   after. A person in no group counts with all the others like them.
5. The change, its items and the tables are written in the same transaction. `look` does the same without writing.

Putting back a saved change is a save with the old values of that change only. `laterChanges` names the later saves that touched the
same things. If the change made a group, putting it back takes the group away, so every later save with that group counts too.
Somebody whose account is closed since is left out.

## Entry points

| Port or command | What it does |
| --- | --- |
| `READ_STANDING` | The answer for one account. The worker reads the tables; the API answers from one picture of all settings, a few seconds old at most and forgotten at a save. An unreadable answer is an error. |
| `READ_OWN_STANDING` | The same for the person whose scope is open, asked once in a transaction however many reads need it. |
| `READ_STANDING_NOW` | Always the tables: whether somebody may open the panel or an operator screen. An admin who was removed is out at once. |
| `SAVE_ACCESS` | `look` and `save` for an admin. Every save is checked to be by an admin inside its transaction. |
| `READ_ACCESS` | Overview, people of a group, finding somebody, history. The caller has checked that it is an admin. |
| `ACCESS_PEOPLE` | Bound by the composition root: names from Social, addresses from Identity. An address is looked up or shown masked, never stored. |
| `operator access grant-admin`, `operator access report` | The first admin and the way back in; who has each feature, since when, and its mark. |

## Tables (migration 0157)

| Table | Holds |
| --- | --- |
| `access.head` | One row: how many changes were saved. A save locks it. |
| `access.groups`, `access.members` | Groups, and who is in them since when and by which change |
| `access.features`, `access.feature_groups` | Who each feature goes to, what the others see, the mark of its switch |
| `access.changes`, `access.change_items` | Every save, by whom, with each thing before and after. A trigger lets them only grow |

Lock order of a save: `access.head`, then the accounts it adds (shared), then its rows. Account deletion never takes `access.head`.

Account deletion removes the memberships and empties the account in the history; the references of the tables do the same when an older
release, which does not know them, deletes an account. Clear exploration keeps everything. The export names
the person's groups. If the only admin deletes their account, nobody can open the panel until `grant-admin` runs.

## Accepted on purpose

- When the notice of a save is lost, a feature can stay open for up to 5 seconds more. A video link that was already given out works
  until it ends, 60 seconds at most.
- A card with the title of a Reel that a friend sent stays in the message; the Reel does not open.
- A command that is sent again gets its old answer, also without the feature. Somebody who has the exact reference of a Reel they kept
  can still remove it: it is their own thing.
- A Scroll that was made for a thread stays readable by its address for the members of the thread.

Tests: `domain/changes.test.ts`, `application/sights.test.ts`, `packages/contracts/src/access.test.ts` (every setting of each feature and what it needs), and
`tests/integration/modules/access.test.ts`.
