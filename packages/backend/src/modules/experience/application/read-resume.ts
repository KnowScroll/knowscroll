import type { ProblemCode, ResumeResponse } from '@knowscroll/contracts';
import type { EncounterRef, ReadNextLinks } from '../../content/public.js';
import type { PersonalAuthority, PersonalScopeTx } from '../../identity/public.js';
import type { NavigationPorts } from './navigation-ports.js';
import { scopeCode } from './navigation-support.js';
import type { JsonValue } from './ports.js';

/** How many of the caller's most recent Scroll openings are looked at, and how far back (D-216). */
export const RESUME_WINDOW = { limit: 8, days: 30 } as const;

/** One of the caller's openings of a Scroll: the exact revision, and what the client of that opening could show. */
export interface Opening {
  readonly source: EncounterRef;
  readonly capabilities: JsonValue;
}

export interface ResumePorts extends Pick<
  NavigationPorts,
  'withPersonalScope' | 'readExactEncounter' | 'readSeriesTotal' | 'readHidden'
> {
  /** The caller's own activated Scroll exposures, newest first, within the window. */
  readonly readRecentOpenings: (
    scope: PersonalScopeTx,
    query: { readonly limit: number; readonly days: number },
  ) => Promise<readonly Opening[]>;
  readonly readNextLinks: ReadNextLinks;
  /** Which of these assets the caller has opened and activated (`READ_VISITED_ASSETS`). */
  readonly readVisitedAssets: (scope: PersonalScopeTx, assetIds: readonly string[]) => Promise<ReadonlySet<string>>;
}

export type ReadResumeResult =
  | { readonly kind: 'read'; readonly resume: ResumeResponse['resume'] }
  | { readonly kind: 'refused'; readonly code: ProblemCode };
export type ReadResume = (authority: PersonalAuthority) => Promise<ReadResumeResult>;

/**
 * `POST /v1/experience/resume/read`: the next Part of a series the caller has started and not yet
 * opened, the thing "continue where you were" offers on the Universe (D-216).
 *
 * Authority: the caller's own personal scope. It reads only the caller's own opened Scrolls and the
 * admitted series, so it names no other person's position and no place inside a Scroll. Newest
 * opening first: the first whose series has a next Part the caller has not opened, that is not
 * hidden and is still admitted, is the answer. Writes nothing, opens nothing and enqueues nothing;
 * opening the Part is the client's own `direct` open, like any address. Not evidence of anything.
 */
export function makeReadResume(p: ResumePorts): ReadResume {
  return async (authority) => {
    const entered = await p.withPersonalScope(authority, async (scope) => {
      // What rules a Part out cheaply is asked for all of them together; only a Part that is left is read in full.
      const openings = await p.readRecentOpenings(scope, RESUME_WINDOW);
      const links = await p.readNextLinks(
        scope,
        openings.map((opening) => opening.source),
      );
      const nextOf = new Map(links.map((link) => [keyOf(link.source), link.target]));
      const assetIds = [...new Set(links.map((link) => link.target.assetId))];
      const hidden = new Set(await p.readHidden(scope, assetIds));
      const visited = await p.readVisitedAssets(scope, assetIds);
      for (const { source, capabilities } of openings) {
        const next = nextOf.get(keyOf(source));
        if (!next || hidden.has(next.assetId) || visited.has(next.assetId)) continue;
        const resume = await offerOf(p, scope, next, capabilities);
        if (resume) return resume;
      }
      return null;
    });
    return entered.kind === 'entered'
      ? { kind: 'read', resume: entered.value }
      : { kind: 'refused', code: scopeCode(entered.refusal.kind) };
  };
}

const keyOf = (ref: EncounterRef) => `${ref.assetId}@${String(ref.assetRevision)}`;

/** The Part as the chip shows it, or nothing when this client cannot open it or its series no longer holds it. */
async function offerOf(
  p: ResumePorts,
  scope: PersonalScopeTx,
  next: EncounterRef,
  capabilities: JsonValue,
): Promise<ResumeResponse['resume']> {
  const target = await p.readExactEncounter(scope, { ...next, capabilities });
  if (!target?.series) return null;
  const total = await p.readSeriesTotal(scope, target.series);
  if (total === undefined || target.series.part > total) return null;
  return { assetId: target.assetId, title: target.metadata.title, part: target.series.part, total };
}
