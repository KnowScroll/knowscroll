/**
 * Who matching may consider. Pure rules over plain facts the caller read inside the person's own scope; nothing here reads a
 * table or knows about a request. The reason a person does not qualify is for logs and tests, never shown to anyone.
 */

/** What is known about one person when matching looks at them. */
export interface QualifyFacts {
  readonly optedIn: boolean;
  /** A claimed sharing profile: members of a room show by name, so a person with none is not put in one. */
  readonly profileClaimed: boolean;
  /** Reading is being recorded now. A person who paused it is not matched: what matching read while paused never counts. */
  readonly recordingOn: boolean;
  /** How many factual planets the person has formed. A brand-new reader is not matched on one read. */
  readonly formedPlanets: number;
  /** Engine rooms the person is in, plus the invitations to one that wait for an answer. */
  readonly engineRooms: number;
}

export interface QualifyRules {
  /** `KS_MATCHMAKER_MAX_ENGINE_ROOMS`: the most engine rooms one person is in at once. */
  readonly maxEngineRooms: number;
}

export type NotQualifiedReason = 'not_opted_in' | 'recording_paused' | 'no_profile' | 'no_planet' | 'engine_rooms_full';

export type Qualification =
  { readonly kind: 'qualified' } | { readonly kind: 'not_qualified'; readonly reason: NotQualifiedReason };

/** The first rule a person fails, or `qualified`. A person who is not opted in fails that rule before any other is looked at. */
export function qualify(facts: QualifyFacts, rules: QualifyRules): Qualification {
  const failed = (reason: NotQualifiedReason): Qualification => ({ kind: 'not_qualified', reason });
  if (!facts.optedIn) return failed('not_opted_in');
  if (!facts.recordingOn) return failed('recording_paused');
  if (!facts.profileClaimed) return failed('no_profile');
  if (facts.formedPlanets < 1) return failed('no_planet');
  if (facts.engineRooms >= rules.maxEngineRooms) return failed('engine_rooms_full');
  return { kind: 'qualified' };
}
