import type { z } from 'zod';
import type { PersonalAuthority } from '../../identity/public.js';
import { increment } from '../domain/friends.js';
import { ownEnvelope, refuse, type Result, type SocialPorts } from './ports.js';
import type { StoredVisibility } from './visibility-store.js';

/** A switch as it is stored: on or off, and its own counter. */
interface Held {
  readonly shared: boolean;
  readonly revision: number;
}

/** One of the person's own switches about direct conversations (SEEN, typing): where it is stored, and the words of its answers. */
export interface OwnSwitch<Command extends { readonly commandId: string; readonly shared: boolean }, Own, Accepted> {
  /** The name its command receipts are stored under. */
  readonly operation: string;
  readonly command: z.ZodType<Command>;
  expectedRevision(command: Command): number;
  held(settings: StoredVisibility): Held;
  changed(settings: StoredVisibility, next: Held): StoredVisibility;
  own(envelope: object, held: Held): Own;
  accepted(answer: object, revisions?: { readonly base: number; readonly accepted: number }): Accepted;
}

/** Reads the caller's own switch. Reading writes nothing and creates no evidence. Own authority only, so nobody else can read it. */
export function makeReadOwnSwitch<C extends { readonly commandId: string; readonly shared: boolean }, Own, A>(
  p: SocialPorts,
  spec: OwnSwitch<C, Own, A>,
) {
  return async (authority: PersonalAuthority): Promise<Result<Own>> => {
    const result = await p.withScope(authority, async (scope): Promise<Result<Own>> => {
      const gate = await p.fenceOwn(scope);
      if (gate.kind !== 'active') return refuse('unavailable');
      const stored = await p.visibility.settings(scope, gate.owner.accountId);
      return { kind: 'ok', value: spec.own(ownEnvelope(scope), spec.held(stored)) };
    });
    return result.kind === 'entered' ? result.value : refuse('unavailable');
  };
}

/**
 * Turns one of the caller's own switches on or off. The wanted state is the command, so a repeat is accepted with no
 * change and no new revision.
 *
 * Authority: the caller's own account, under their personal root. Effects: the settings row and the command receipt.
 * Nobody is told: what the other person sees follows from the switches each time it is asked. No model call, no queue
 * work, no evidence.
 * Retry: the same command ID with the same body replays the first answer; a stale expected revision is
 * `stale_revision` and the client rereads.
 */
export function makeSetOwnSwitch<C extends { readonly commandId: string; readonly shared: boolean }, Own, A>(
  p: SocialPorts,
  spec: OwnSwitch<C, Own, A>,
) {
  return async (authority: PersonalAuthority, input: unknown): Promise<Result<A>> => {
    const parsed = spec.command.safeParse(input);
    if (!parsed.success) return refuse('invalid_input');
    const command = parsed.data;
    const result = await p.withScope(authority, async (scope): Promise<Result<A>> => {
      const gate = await p.fenceOwn(scope);
      if (gate.kind !== 'active') return refuse('unavailable');
      const accountId = gate.owner.accountId;
      const key = {
        commandId: command.commandId,
        operation: spec.operation,
        outcomeVersion: 1,
        requestHash: p.hash(spec.operation, command),
      };
      const receipt = await p.store.findReceipt(scope, key);
      if (receipt.kind === 'refused') return receipt;
      if (receipt.kind === 'replay')
        return { kind: 'ok', value: spec.accepted({ ...(receipt.outcome as object), replayed: true }) };
      const stored = await p.visibility.settings(scope, accountId);
      const held = spec.held(stored);
      if (held.revision !== spec.expectedRevision(command)) return refuse('stale_revision');
      const changed = held.shared !== command.shared;
      const revision = changed ? increment(held.revision) : held.revision;
      await p.store.beginReceipt(scope, key);
      if (changed)
        await p.visibility.saveSettings(scope, accountId, spec.changed(stored, { shared: command.shared, revision }));
      const value = spec.accepted(
        {
          ...ownEnvelope(scope),
          commandId: command.commandId,
          recordedAt: p.now().toISOString(),
          replayed: false,
          outcome: 'accepted',
        },
        { base: held.revision, accepted: revision },
      );
      await p.store.receipt(scope, key, value as object);
      return { kind: 'ok', value };
    });
    return result.kind === 'entered' ? result.value : refuse('unavailable');
  };
}
