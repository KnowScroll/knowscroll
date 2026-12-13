/**
 * Who of the people waiting to join an engine room is let in, once blocks are taken into account (v6 5.3). A block made after a match
 * must not put two people in one room: "At admit, a yes-sayer who is in a block either way with a current member does not join."
 *
 * The decision runs inside one person's own scope (`me`), so it can know only the blocks `me` is part of, both ways: the ones `me` made
 * and the ones made against `me` (the second only ever decides, and is never shown). It walks the people who said yes in the order they
 * answered; each is let in unless `me` is in a block with a person already in the room or already let in, so every pair that includes
 * `me` is judged and no such pair is ever admitted together. Pairs of two other people are judged when one of them is the person in
 * scope, the next time one answers or the settle opens a room.
 */
export interface Admission {
  /** Everyone let in, in the order they answered. */
  readonly accepted: readonly string[];
  /** Whether `me` is one of them. */
  readonly meIn: boolean;
}

export function admission(facts: {
  /** The account whose scope decides. */
  readonly me: string;
  /** The people waiting to join, in the order they said yes. `me` may be one of them. */
  readonly waiting: readonly string[];
  /** The people who are members now. */
  readonly members: readonly string[];
  /** Of the members and the waiting, the ones in a block with `me` either way. */
  readonly blockedWithMe: ReadonlySet<string>;
}): Admission {
  const joined = new Set(facts.members);
  const accepted: string[] = [];
  for (const candidate of facts.waiting) {
    const clash =
      candidate === facts.me
        ? [...joined].some((other) => facts.blockedWithMe.has(other))
        : joined.has(facts.me) && facts.blockedWithMe.has(candidate);
    if (clash) continue;
    joined.add(candidate);
    accepted.push(candidate);
  }
  return { accepted, meIn: accepted.includes(facts.me) };
}
