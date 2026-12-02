import type { PersonalScopeTx } from '../../identity/public.js';
import type { Catalogue } from '../domain/catalogue.js';
import { pinCatalogue } from './catalogue.js';
import { modelContextItems } from './role.js';
import { requiredChanges } from '../domain/formation.js';
import {
  GROUPING,
  groupNameIssue,
  planGroups,
  type GroupNaming,
  type Grouping,
  type ProposedGroupName,
  type TouchedGroup,
} from '../domain/groups.js';
import { EVALUATION } from '../domain/evaluation.js';
import { derivedGroupId } from '../domain/ids.js';
import type { FormationFacts } from '../domain/policy.js';
import type { GeographyContext, GeographyPorts, StoredGroup, StoredGrouping, StoredSystem } from './ports.js';

/** The domain's view of what is stored: groups by key, stars by their system's catalogue id. */
function groupingOf(systems: readonly StoredSystem[], stored: StoredGrouping): Grouping {
  const keyOf = new Map(stored.groups.map((group) => [group.id, group.key]));
  const systemOf = new Map(systems.map((system) => [system.id, system.systemId]));
  return {
    superclusters: stored.groups.filter((group) => group.level === 'supercluster').map((group) => ({ key: group.key })),
    clusters: stored.groups.flatMap((group) =>
      group.level === 'cluster' && group.superclusterId !== undefined && keyOf.has(group.superclusterId)
        ? [{ key: group.key, superclusterKey: keyOf.get(group.superclusterId)! }]
        : [],
    ),
    stars: stored.members.flatMap((member) => {
      const systemId = systemOf.get(member.systemObjectId);
      const clusterKey = keyOf.get(member.clusterId);
      return systemId !== undefined && clusterKey !== undefined ? [{ systemId, clusterKey }] : [];
    }),
  };
}

/** The person's stars that no group holds yet, oldest first (the store lists systems in the order they formed). */
function ungroupedOf(systems: readonly StoredSystem[], grouping: Grouping): readonly StoredSystem[] {
  const grouped = new Set(grouping.stars.map((star) => star.systemId));
  return systems.filter((system) => !grouped.has(system.systemId));
}

/**
 * What a Cartographer run asks the model to name: the groups that this run's stars would form or join. Those stars are the
 * person's stored stars that no group holds yet (stars that formed before grouping existed, grouped on this run) and the
 * systems the rules make due now, which form after them, in key order (`StoredSystem`'s order for one revision). The model's
 * name for a group is used only if the settle finds the same group with the same stars (`settleGroups`). Reads the person's
 * systems, groups and planet names; writes nothing. `undefined` when no star is waiting for a group.
 */
export async function prepareNaming(
  p: Pick<GeographyPorts, 'store'>,
  scope: PersonalScopeTx,
  facts: FormationFacts,
  catalogue: Catalogue,
): Promise<GroupNaming | undefined> {
  const required = requiredChanges(facts).operations;
  // The common case, a run that forms no star for a person whose stars are all grouped, reads nothing more.
  if (!required.some((operation) => operation.kind === 'create_system') && !(await p.store.hasUngroupedStars(scope)))
    return undefined;
  const systems = await p.store.systems(scope);
  const stored = await p.store.grouping(scope);
  const grouping = groupingOf(systems, stored);
  const candidate = (key: string) => facts.candidates.find((slot) => slot.key === key);
  const due = required
    .flatMap((operation) => {
      if (operation.kind !== 'create_system') return [];
      const slot = candidate(operation.key);
      return slot ? [{ key: slot.key, systemId: slot.conceptId, label: operation.label }] : [];
    })
    .sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));
  const newStars = [...ungroupedOf(systems, grouping), ...due];
  if (!newStars.length) return undefined;
  const plan = planGroups(
    grouping,
    newStars.map((star) => star.systemId),
    (a, b) => catalogue.closeness(a, b),
  );
  const asked = plan.touched.slice(0, GROUPING.namesPerRun);
  const stars = new Map([...systems, ...due].map((star) => [star.systemId, star]));
  const keysAsked = [...new Set(asked.flatMap((group) => group.stars))].flatMap(
    (systemId) => stars.get(systemId)?.key ?? [],
  );
  const storedPlanets = await p.store.planetNames(scope, keysAsked);
  const duePlanets = required.flatMap((operation) => {
    if (operation.kind !== 'form_planet') return [];
    const parentKey = candidate(operation.key)?.parentKey;
    return parentKey === undefined ? [] : [{ parentKey, label: operation.label }];
  });
  const names = new Map(stored.groups.map((group) => [group.key, group.name]));
  return {
    groups: asked.map((group) => {
      const keys = group.stars.flatMap((systemId) => stars.get(systemId)?.key ?? []);
      const planetNames = [
        ...keys.flatMap((key) => storedPlanets.get(key) ?? []),
        ...duePlanets.filter((planet) => keys.includes(planet.parentKey)).map((planet) => planet.label),
      ].slice(0, GROUPING.planetNamesPerGroup);
      const name = names.get(group.key);
      return {
        key: group.key,
        level: group.level,
        stars: group.stars,
        starNames: group.stars.map((systemId) => stars.get(systemId)?.label ?? systemId),
        planetNames,
        ...(name === undefined ? {} : { name }),
      };
    }),
  };
}

const sameStars = (a: readonly string[], b: readonly string[]) =>
  a.length === b.length && a.every((star, index) => star === b[index]);

/**
 * Groups every star of the person that no group holds yet, in the order they formed, and names the groups that formed or
 * gained a star (#871, D-446). Runs in the transaction that settles a Cartographer run, after its apply, so a star formed by
 * the run is grouped with it and a star that formed before grouping existed is grouped on the person's next run, or at once by
 * the operator's backfill.
 *
 * A group's name is the model's when the run asked for it (`naming`), the group ended the run with exactly the stars it was
 * asked about, and code accepts the name (`groupNameIssue`). Otherwise a new group takes its first star's name and a group that
 * gained a star keeps the name it had. Nothing already grouped moves. Reads the person's systems and groups under the held root;
 * writes groups, memberships and renames. Never refuses: a run's places never wait on their groups. Returns how many stars
 * it grouped (none when no star waited). The operator's backfill calls it with no model and no names (`makeBackfillGroups`).
 */
export async function settleGroups(
  p: Pick<GeographyPorts, 'store' | 'mac'>,
  scope: PersonalScopeTx,
  catalogue: Catalogue,
  naming: GroupNaming | undefined,
  proposed: readonly ProposedGroupName[] | undefined,
): Promise<number> {
  const systems = await p.store.systems(scope);
  const stored = await p.store.grouping(scope);
  const grouping = groupingOf(systems, stored);
  const waiting = ungroupedOf(systems, grouping);
  if (!waiting.length) return 0;
  const plan = planGroups(
    grouping,
    waiting.map((system) => system.systemId),
    (a, b) => catalogue.closeness(a, b),
  );
  const secret = (await p.store.placeSecret(scope, true))!;
  const byKey = new Map(stored.groups.map((group) => [group.key, group]));
  const idOf = (key: string) => byKey.get(key)?.id ?? derivedGroupId(p.mac, secret, key);
  const named = new Map(stored.groups.map((group) => [group.key, group.name]));
  const chosen = chosenNames(plan.touched, systems, named, naming, proposed);
  let formedOrder = Math.max(0, ...stored.groups.map((group) => group.formedOrder));
  const formed: StoredGroup[] = [];
  const form = (key: string, superclusterKey: string | undefined) => {
    if (byKey.has(key)) return;
    const name = chosen.get(key)!;
    formedOrder += 1;
    formed.push({
      id: idOf(key),
      key,
      level: superclusterKey === undefined ? 'supercluster' : 'cluster',
      ...(superclusterKey === undefined ? {} : { superclusterId: idOf(superclusterKey) }),
      formedOrder,
      name: name.name,
      nameSource: name.source,
    });
  };
  for (const group of plan.grouping.superclusters) form(group.key, undefined);
  for (const group of plan.grouping.clusters) form(group.key, group.superclusterKey);
  const renamed = plan.touched.flatMap((group) => {
    const name = chosen.get(group.key);
    const existing = byKey.get(group.key);
    return existing && name && name.name !== existing.name
      ? [{ id: existing.id, name: name.name, nameSource: name.source }]
      : [];
  });
  const idOfSystem = new Map(systems.map((system) => [system.systemId, system.id]));
  let joinedOrder = Math.max(0, ...stored.members.map((member) => member.joinedOrder));
  const members = plan.grouping.stars.slice(grouping.stars.length).map((star) => {
    joinedOrder += 1;
    return { systemObjectId: idOfSystem.get(star.systemId)!, clusterId: idOf(star.clusterKey), joinedOrder };
  });
  await p.store.saveGroups(scope, { formed, renamed, members });
  return members.length;
}

/**
 * The name each touched group ends the run with. A model name must be for the very group the run asked about and pass the
 * code's checks against every other group's name and every star's name; names are decided oldest group first, so two groups
 * given one name keep the first. A new group without one takes its first star's name; an older group keeps its own.
 */
function chosenNames(
  touched: readonly TouchedGroup[],
  systems: readonly StoredSystem[],
  named: ReadonlyMap<string, string>,
  naming: GroupNaming | undefined,
  proposed: readonly ProposedGroupName[] | undefined,
): Map<string, { readonly name: string; readonly source: 'model' | 'first_star' }> {
  const asked = new Map((naming?.groups ?? []).map((group) => [group.key, group]));
  const offered = new Map<string, string>();
  for (const entry of proposed ?? []) if (!offered.has(entry.key)) offered.set(entry.key, entry.name);
  const starNames = systems.map((system) => system.label);
  const label = new Map(systems.map((system) => [system.systemId, system.label]));
  const result = new Map<string, { readonly name: string; readonly source: 'model' | 'first_star' }>();
  const current = new Map(named);
  for (const group of touched) {
    const request = asked.get(group.key);
    const offer = offered.get(group.key);
    const others = [...current.entries()].filter(([key]) => key !== group.key).map(([, name]) => name);
    if (
      request !== undefined &&
      offer !== undefined &&
      request.level === group.level &&
      sameStars(request.stars, group.stars) &&
      groupNameIssue(offer, { groupNames: others, starNames }) === undefined
    ) {
      result.set(group.key, { name: offer, source: 'model' });
      current.set(group.key, offer);
    } else if (group.formed) {
      const first = label.get(group.stars[0]!) ?? group.stars[0]!;
      result.set(group.key, { name: first, source: 'first_star' });
      current.set(group.key, first);
    }
  }
  return result;
}

/** The catalogue release a run's context was frozen against, read from memory (the run read it already), pinned. */
export async function contextCatalogue(
  p: Pick<GeographyPorts, 'catalogue'>,
  context: Pick<GeographyContext, 'catalogueRelease'>,
): Promise<Catalogue | undefined> {
  const snapshot =
    context.catalogueRelease === undefined
      ? await p.catalogue.current()
      : await p.catalogue.release(context.catalogueRelease);
  return snapshot === undefined ? undefined : pinCatalogue(snapshot);
}

/**
 * The grouping step of a settled Cartographer run: `settleGroups` against the run's own catalogue release, with the names the
 * model proposed (none when it was not asked or gave nothing usable). Skipped when the owner is no longer active.
 */
export async function settleRunGroups(
  p: Pick<GeographyPorts, 'store' | 'mac' | 'catalogue' | 'ownerActive'>,
  scope: PersonalScopeTx,
  context: GeographyContext,
  proposed: readonly ProposedGroupName[] | undefined,
): Promise<void> {
  if (!(await p.store.hasUngroupedStars(scope))) return;
  const catalogue = await contextCatalogue(p, context);
  if (catalogue === undefined || !(await p.ownerActive(scope))) return;
  await settleGroups(p, scope, catalogue, context.naming, proposed);
}

/**
 * The context with the groups a run asks to name, while it still fits a frozen context's bound (`EVALUATION.contextBytes`)
 * and one model request (`modelContextItems`); otherwise the context as it was, and the groups take their first star's name at
 * settle. Naming never costs a run the model's say on the places that are due.
 */
export function withNaming(context: GeographyContext, naming: GroupNaming | undefined): GeographyContext {
  if (naming === undefined) return context;
  const named = { ...context, naming };
  const fits =
    new TextEncoder().encode(JSON.stringify(named)).byteLength <= EVALUATION.contextBytes &&
    modelContextItems(named) !== undefined;
  return fits ? named : context;
}
