import { ROOM_PRESENCE_LEASE_MS } from '@knowscroll/contracts';
import { HARNESS_PROMPT_VERSION } from '../../../../reasoning/public.js';
import type {
  ProductionAuthority,
  ProductionReasoningHarness,
  WithProductionScope,
} from '../../../../reasoning/public.js';
import type { CheckPersonalOwnerActive, PersonalAuthority, PersonalScopeTx } from '../../../identity/public.js';
import { roomAcceptsPosts } from '../../domain/membership.js';
import type { CastMember } from '../../domain/residents/cast.js';
import { ROLE_RULES, type AnswerKind } from '../../domain/residents/roles.js';
import { SCENE_RULES, closingLine, type SceneRules } from '../../domain/residents/scene.js';
import { SCENE_PASS_ROUNDS, type ScenePassJob } from '../../events.js';
import type { ReadGround } from './answer-ground.js';
import { roomModel, closeSteps } from './cast-pass.js';
import { recordResidentMentionNotice } from '../mentions.js';
import {
  hasResident,
  residentOf,
  residentTopicOf,
  type DroppedReason,
  type RoomLock,
  type RoomPorts,
  type SceneRow,
} from '../ports.js';
import { planScene, type ScenePlanResult } from './scene-plan.js';
import { SCENE_ROLE_VERSION, greetingRole, sceneRole, type SceneMaterial } from './scene-role.js';

/** The worker's consumer of `rooms.scene-pass`. */
export type ScenePass = (job: ScenePassJob, signal: AbortSignal) => Promise<void>;

export interface ScenePassPorts extends RoomPorts {
  readonly ownerActive: CheckPersonalOwnerActive;
  /** The model the worker is configured for; recorded on every line. */
  readonly model: string;
  /** The generation of the `rooms` root this worker works under. */
  readonly generation: number;
  /** The library passages a line may rest on, read outside any transaction (D-301). */
  readonly readGround: ReadGround;
}

/** What step 1 of a plan hands on: the bounds the router set, the material, and the passages' topic. */
interface Prepared {
  readonly scene: SceneRow;
  readonly material: SceneMaterial;
  readonly rules: SceneRules;
  readonly topic: ReturnType<typeof residentTopicOf>;
}

/** The kind a resident's scene line is shown as: a skeptic offers another perspective, every other role explains. */
const kindOfLine = (role: CastMember['role']): AnswerKind =>
  role === 'skeptic' ? 'perspective' : ROLE_RULES[role].kinds[0];

/**
 * The residents' scene and welcome (v6 5.4), in two kinds of job. The plan (`line` 0) is one model call that writes up to four lines,
 * then one call of the support check over them, outside any transaction and under the room scope as `ambient` roles; it stores the lines
 * that passed on the scene's first row. Each line (`line` 1 to 4) is then said by a job of its own, a short wait after the one before,
 * and every one of them first looks at the room as it is then: nothing is posted unless the room is open, the resident is still in the
 * cast, a person has the room open (a lease newer than 60 seconds), no person has written since the scene began, and nobody is typing
 * (the line is put off for a bounded time). The last line asks one present person in by name: code chooses the person at that moment,
 * writes the `@handle` and stores the mention with a notice whose actor is the resident, and the model never sees a name.
 *
 * Authority: the worker acts as a system actor for the universe of the member whose presence beat queued the look, only to take the
 * room lock in the blueprint's order and to stop when that person is gone (a deleted account or a privacy reset ends the scene).
 *
 * Failure/retry: a redelivery finds the scene's row and its posted lines and does what remains; every run's ID is derived from the
 * scene's, so a redelivery never pays twice. A scene that ends early (nobody here, a person wrote, a long typing hold) says nothing
 * more and keeps its reason on its first row. A line is posted only if it was checked: nothing here posts words the support check
 * did not read.
 */
export function makeScenePass(
  p: ScenePassPorts,
  harness: ProductionReasoningHarness,
  withRoomScope: WithProductionScope,
): ScenePass {
  const roomAuthority: ProductionAuthority = { scopeId: 'rooms', generation: p.generation };

  /** Whether a person present for residents has the room open at `now`: a fresh lease, a current member whose AI is not Off. */
  const presentNow = async (lock: RoomLock, now: Date): Promise<boolean> =>
    (await p.presence.freshForResidents(lock, new Date(now.getTime() - ROOM_PRESENCE_LEASE_MS), 1)).length > 0;

  /** Step 1 of a plan, in one transaction: the scene is still wanted, someone is here, and the material is reduced to what a model may read. */
  async function preparePlan(scope: PersonalScopeTx, job: ScenePassJob): Promise<Prepared | undefined> {
    if (!p.residentsEnabled || !(await p.ownerActive(scope))) return undefined;
    const lock = await p.rooms.lock(scope, job.roomId, 'write');
    if (!lock) return undefined;
    const scene = await p.ai.readScene(lock, job.turnId);
    if (scene?.state !== 'queued' || scene.plan !== undefined) return undefined;
    const room = await p.rooms.roomRow(lock);
    const now = p.now();
    // Nothing reached the provider: the turn is handed back, so it no longer counts against the caps.
    const handBack = async () => {
      await p.ai.settle(lock, scene.turnId, { state: 'failed', at: now, dispatched: false });
      return undefined;
    };
    if (!roomAcceptsPosts(room.status) || !hasResident(room, scene.residentId)) return handBack();
    if (!(await presentNow(lock, now)) || (await p.cast.scopeSpent(lock, now))) return handBack();
    const speakers = room.cast.filter((member) => job.speakers.includes(member.residentId));
    if (speakers.length === 0 || !speakers.some((member) => member.residentId === scene.residentId)) return handBack();
    const topic = residentTopicOf(room);
    const catalogue = await p.catalogue.current();
    const memory = await p.feed.memory(lock);
    return {
      scene,
      topic,
      material: {
        turnId: scene.turnId,
        roomName: room.name,
        topicMeaning: catalogue.concept(topic.id)?.meaning,
        memory: memory?.state === 'ready' && memory.body !== null ? memory.body : undefined,
        speakers,
        opener: scene.residentId,
      },
      rules: {
        speakers: speakers.map((member) => member.residentId),
        opener: scene.trigger === 'room_opened' ? undefined : scene.residentId,
        offered: new Set<string>(),
        maxLines: job.maxLines,
      },
    };
  }

  /** Step 2, outside every transaction: the passages for the room's idea, then the plan and the check. */
  async function plan(prepared: Prepared, signal: AbortSignal): Promise<ScenePlanResult | 'no_ground'> {
    const { scene, material, topic } = prepared;
    // The room's idea is what a scene speaks to; what the room has said lately (its memory) only breaks a tie (#1009).
    const ground = await p.readGround(topic, {
      focus: [material.roomName, material.topicMeaning].filter(Boolean).join('\n'),
      context: material.memory ?? '',
    });
    if (ground.length === 0) return 'no_ground';
    const offered = new Set(ground.map((passage) => passage.handle));
    const rules: SceneRules = { ...prepared.rules, offered };
    const greeting = scene.trigger === 'room_opened';
    return planScene(
      roomModel(harness, roomAuthority),
      {
        turnId: scene.turnId,
        role: greeting ? greetingRole(scene.residentId, offered) : sceneRole(rules),
        material,
        ground,
        plan: greeting ? { kind: 'greeting' } : { kind: 'scene', rules },
        idFor: p.idFor,
      },
      signal,
    );
  }

  /** Step 3 of a plan, in one transaction: keep the lines that passed and queue the first, or settle the turn without a word. */
  async function applyPlan(
    scope: PersonalScopeTx,
    job: ScenePassJob,
    result: ScenePlanResult | 'no_ground',
  ): Promise<'settled' | 'gone'> {
    if (!(await p.ownerActive(scope))) return 'gone';
    const lock = await p.rooms.lock(scope, job.roomId, 'write');
    if (!lock) return 'gone';
    const scene = await p.ai.readScene(lock, job.turnId);
    if (scene?.state !== 'queued' || scene.plan !== undefined) return 'settled';
    const at = p.now();
    if (result === 'no_ground') {
      // No passage fits: no model was asked and a resident that spoke on its own has nothing it may say.
      await p.ai.settle(lock, scene.turnId, { state: 'failed', at, dispatched: false });
      return 'settled';
    }
    if (result.kind === 'failed') {
      if (result.verdict.scopeSpent === true) await p.cast.noteScopeSpent(lock, at);
      await p.ai.settle(lock, scene.turnId, { state: 'failed', at, dispatched: result.verdict.dispatched });
      return 'settled';
    }
    if (result.kind === 'nothing') {
      await p.ai.settle(lock, scene.turnId, {
        state: 'declined',
        at,
        dispatched: true,
        ...(result.support === undefined ? {} : { support: result.support }),
      });
      return 'settled';
    }
    await p.ai.keepPlan(lock, scene.turnId, {
      lines: result.lines,
      attemptId: result.attemptId,
      support: result.support,
    });
    await queueLine(scope, job, 1, at, 0);
    return 'settled';
  }

  /** Queues line `line` of the scene, at `startAfter`; the job's ID is the scene, the line and the round, so a repeat queues nothing more. */
  const queueLine = (scope: PersonalScopeTx, job: ScenePassJob, line: number, startAfter: Date, round: number) =>
    p.enqueueScenePass(
      scope,
      { ...job, line, round, speakers: [], maxLines: 4 },
      startAfter.getTime() <= p.now().getTime() ? undefined : startAfter,
    );

  /**
   * One line of the scene, in one transaction. Every rule is read again under the room lock, as the room is now: a scene that has
   * stopped being wanted ends here and says nothing more.
   */
  async function sayLine(scope: PersonalScopeTx, job: ScenePassJob): Promise<void> {
    if (!p.residentsEnabled || !(await p.ownerActive(scope))) return;
    const lock = await p.rooms.lock(scope, job.roomId, 'write');
    if (!lock) return;
    const scene = await p.ai.readScene(lock, job.turnId);
    if (scene?.plan === undefined) return;
    const planned = scene.plan.lines[job.line - 1];
    const now = p.now();
    // A delivery of a line that was already said only makes sure the next one is queued; a line is never said out of order.
    if (scene.posted >= job.line) {
      if (job.line < scene.plan.lines.length)
        await queueLine(scope, job, job.line + 1, new Date(now.getTime() + SCENE_RULES.lineWaitMs), 0);
      return;
    }
    if (planned === undefined || scene.posted !== job.line - 1) return;

    /** The scene stops here. Nothing was written for this line. A scene that said nothing yet settles its paid first row. */
    const stop = async (reason?: DroppedReason) => {
      if (scene.posted === 0) await p.ai.settle(lock, scene.turnId, { state: 'failed', at: now, dispatched: true });
      await p.ai.endScene(lock, scene.turnId, reason);
    };
    const room = await p.rooms.roomRow(lock);
    const resident = residentOf(room, planned.speaker);
    if (!roomAcceptsPosts(room.status) || resident === undefined) return stop();
    // A person wrote since the scene began: the scene is over, whatever it was about to say.
    const lastHumanAt = await p.discussions.lastMessageAt(lock);
    if (lastHumanAt !== undefined && lastHumanAt > scene.createdAt) return stop('human_spoke');
    // Nobody has the room open now: the turn was paid for and is dropped before anything is written.
    if (!(await presentNow(lock, now))) return stop('nobody_here_at_post');
    const typing = await p.cast.typingUntil(lock, scene.discussionId, now);
    if (typing !== undefined) {
      // Someone is typing: this line waits for the hold to lapse, a bounded number of times, and never interrupts a person.
      if (job.round >= SCENE_PASS_ROUNDS) return stop('typing_hold');
      await queueLine(scope, job, job.line, new Date(typing.getTime() + 1_000), job.round + 1);
      return;
    }

    const closing = job.line === scene.plan.lines.length && scene.trigger === 'scene';
    let text = planned.text;
    let asked: { readonly accountId: string; readonly start: number; readonly length: number } | undefined;
    if (closing) {
      // The last line asks one present person in. Code chooses who, from the people who have the room open right now.
      const candidates = await p.cast.askInCandidates(lock, new Date(now.getTime() - ROOM_PRESENCE_LEASE_MS), 10);
      const people: ReadonlyMap<string, { readonly handle: string }> =
        candidates.length === 0 ? new Map() : await p.people.byAccounts(scope, candidates);
      const accountId = candidates.find((candidate) => people.get(candidate) !== undefined);
      if (accountId === undefined) return stop('nobody_here_at_post');
      const ask = closingLine(people.get(accountId)!.handle, planned.text);
      text = ask.text;
      asked = { accountId, ...ask.mention };
    }

    const messageId = p.newId();
    const stored = await p.discussions.append(lock, scene.discussionId, {
      kind: 'ai',
      messageId,
      residentId: planned.speaker,
      aiKind: kindOfLine(resident.role),
      text,
      recordedAt: now,
      trigger: scene.trigger,
    });
    if (asked !== undefined) {
      await p.discussions.saveMentions(lock, scene.discussionId, stored.sequence, [{ kind: 'person', ...asked }]);
      await recordResidentMentionNotice(
        {
          notifyAmong: (accountIds) => p.rooms.notifyAmong(lock, accountIds),
          record: (notices, at) => p.notices.record(scope, notices, at),
        },
        {
          accountId: asked.accountId,
          residentId: planned.speaker,
          roomId: job.roomId,
          discussionId: scene.discussionId,
          messageSequence: stored.sequence,
          now,
        },
      );
    }
    const provenance = {
      roleVersion: SCENE_ROLE_VERSION,
      promptVersion: HARNESS_PROMPT_VERSION,
      model: p.model,
      attemptId: scene.plan.attemptId,
    };
    if (job.line === 1)
      await p.ai.settle(lock, scene.turnId, {
        state: 'completed',
        at: now,
        messageId,
        provenance,
        ...(scene.plan.support === undefined ? {} : { support: scene.plan.support }),
      });
    else
      await p.ai.insertLine(lock, {
        turnId: p.newId(),
        sceneId: scene.turnId,
        line: job.line,
        discussionId: scene.discussionId,
        residentId: planned.speaker,
        messageId,
        trigger: scene.trigger,
        counts: await p.ai.capCounts(lock, { now, residentId: planned.speaker, authorAccountId: null }),
        provenance,
        ...(scene.plan.support === undefined ? {} : { support: scene.plan.support }),
        now,
      });
    if (job.line < scene.plan.lines.length)
      await queueLine(scope, job, job.line + 1, new Date(now.getTime() + SCENE_RULES.lineWaitMs), 0);
    else await p.ai.endScene(lock, scene.turnId);
    // The room's members read the new line within seconds, not at the next poll.
    await p.rooms.announce(lock, now);
  }

  return async (job, signal) => {
    const authority: PersonalAuthority = {
      universeId: job.universeId,
      privacyEpoch: job.privacyEpoch,
      actor: { kind: 'system', purpose: 'rooms.scene-pass' },
    };
    if (job.line > 0) {
      await p.withScope(authority, (scope) => sayLine(scope, job));
      return;
    }
    const prepared = await p.withScope(authority, (scope) => preparePlan(scope, job));
    if (prepared.kind !== 'entered' || prepared.value === undefined) return;
    const result = await plan(prepared.value, signal);
    // The check's run is finished, so it closes now; the writer's closes once the turn is settled.
    const [writer, ...others] = result === 'no_ground' ? [] : result.runs;
    await closeSteps(harness, withRoomScope, roomAuthority, others);
    const applied = await p.withScope(authority, (scope) => applyPlan(scope, job, result));
    if (applied.kind !== 'entered' || applied.value !== 'settled' || writer === undefined) return;
    await closeSteps(harness, withRoomScope, roomAuthority, [writer]);
  };
}
