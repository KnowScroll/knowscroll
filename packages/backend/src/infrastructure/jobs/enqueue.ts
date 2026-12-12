import { fromKysely, type PgBoss } from 'pg-boss';
import { z } from 'zod';
import type { Transaction } from 'kysely';
import type { PersonalScopeTx } from '../../modules/identity/public.js';
import type { Database } from '../postgres/database.js';
import { transactionOf } from '../postgres/personal-scope.js';
import type { QueueDefinition } from './queues.js';

/**
 * The job port: send durable work in the caller's open transaction (blueprint §19 "Durable work
 * and disposable notices"). Requires the transaction capability, so work can only be enqueued
 * together with the state change that needs it; a rollback removes both.
 */
export type EnqueueJob = <Payload>(
  scope: PersonalScopeTx,
  queue: QueueDefinition<Payload>,
  payload: Payload,
  options?: EnqueueOptions,
) => Promise<void>;

/** Scheduling and identity of one job. Internal server metadata, never caller input. */
export interface EnqueueOptions {
  readonly startAfter?: Date;
  /** A stable lowercase UUID: one job per ID while pg-boss retains it. */
  readonly jobId?: string;
  /**
   * A key that makes the work unique while it is queued, retrying or active. Only for a queue declared
   * `exclusive`, where a second send with the same key is refused by pg-boss.
   */
  readonly singletonKey?: string;
  /**
   * With `jobId` or `singletonKey`: a job with that identity already exists, so this send is a no-op
   * instead of an error. For work that many senders ask for and that must exist once.
   */
  readonly duplicate?: 'ignore';
  /** pg-boss priority, 0 to 100; higher is claimed first. */
  readonly priority?: number;
}

const OPTION_KEYS: ReadonlySet<string | symbol> = new Set([
  'startAfter',
  'jobId',
  'singletonKey',
  'duplicate',
  'priority',
]);

/**
 * Creates the job port over a started `producer` pg-boss instance. The payload is validated
 * against the queue schema first. `boss.send(…, { db: fromKysely(trx) })` writes the job through
 * the scope's own transaction, never a fresh connection.
 */
export function makeEnqueueJob(boss: PgBoss): EnqueueJob {
  return async (scope, queue, payload, options) => {
    // Snapshot only literal data before awaiting; explicit undefined and accessors never turn
    // into an omitted scheduling/identity fence. These options are internal server metadata.
    let startAfter: Date | undefined;
    let jobId: string | undefined;
    let singletonKey: string | undefined;
    let duplicate: 'ignore' | undefined;
    let priority: number | undefined;
    if (options !== undefined) {
      let fields: PropertyDescriptorMap;
      try {
        if (
          options === null ||
          (Object.getPrototypeOf(options) !== Object.prototype && Object.getPrototypeOf(options) !== null)
        )
          throw new Error('JOB_OPTIONS_INVALID');
        fields = Object.getOwnPropertyDescriptors(options);
        if (Reflect.ownKeys(fields).some((key) => !OPTION_KEYS.has(key))) throw new Error('JOB_OPTIONS_INVALID');
        if (Object.values(fields).some((field) => !('value' in field) || !field.enumerable))
          throw new Error('JOB_OPTIONS_INVALID');
      } catch {
        throw new Error('JOB_OPTIONS_INVALID');
      }
      if (fields.startAfter) {
        const value: unknown = fields.startAfter.value;
        let millis: number;
        try {
          if (!(value instanceof Date)) throw new Error('JOB_START_AFTER_INVALID');
          millis = Date.prototype.getTime.call(value);
        } catch {
          throw new Error('JOB_START_AFTER_INVALID');
        }
        if (!Number.isFinite(millis) || millis > Date.now() + 86400000) throw new Error('JOB_START_AFTER_INVALID');
        startAfter = new Date(millis);
      }
      if (fields.jobId) {
        const value: unknown = fields.jobId.value;
        if (typeof value !== 'string' || !z.uuid().safeParse(value).success || value !== value.toLowerCase())
          throw new Error('JOB_ID_INVALID');
        jobId = value;
      }
      if (fields.singletonKey) {
        const value: unknown = fields.singletonKey.value;
        if (typeof value !== 'string' || !/^[A-Za-z0-9:._-]{1,200}$/.test(value))
          throw new Error('JOB_OPTIONS_INVALID');
        singletonKey = value;
      }
      if (fields.duplicate) {
        if (fields.duplicate.value !== 'ignore' || (jobId === undefined && singletonKey === undefined))
          throw new Error('JOB_OPTIONS_INVALID');
        duplicate = 'ignore';
      }
      if (fields.priority) {
        const value: unknown = fields.priority.value;
        if (typeof value !== 'number' || !Number.isInteger(value) || value < 0 || value > 100)
          throw new Error('JOB_OPTIONS_INVALID');
        priority = value;
      }
    }
    const data = queue.payload.parse(payload) as object;
    const id = await boss.send(queue.name, data, {
      db: fromKysely(transactionOf(scope)),
      ...(startAfter ? { startAfter } : {}),
      ...(jobId ? { id: jobId } : {}),
      ...(singletonKey === undefined ? {} : { singletonKey }),
      ...(priority === undefined ? {} : { priority }),
    });
    if (id === null && duplicate === 'ignore') return;
    if (id === null) throw new Error(`pg-boss did not create a job on ${queue.name}`);
    if (jobId !== undefined && id !== jobId) throw new Error('JOB_ID_MISMATCH');
  };
}

/**
 * The job port for maintenance that holds a transaction but no personal root: recovery passes and
 * a retry that anyone holding a deletion receipt may ask for. The work it sends is idempotent and
 * rechecks authority itself. As with `EnqueueJob`, the job is written through the caller's own
 * transaction, so a rollback removes it.
 */
export type EnqueueInTransaction = <Payload>(
  trx: Transaction<Database>,
  queue: QueueDefinition<Payload>,
  payload: Payload,
  /** A stable lowercase UUID: with it, a job that already exists is left as it is and nothing is queued twice. */
  options?: { readonly jobId?: string },
) => Promise<void>;

export function makeEnqueueInTransaction(boss: PgBoss): EnqueueInTransaction {
  return async (trx, queue, payload, options) => {
    const data = queue.payload.parse(payload) as object;
    const jobId = options?.jobId;
    if (jobId !== undefined && (!z.uuid().safeParse(jobId).success || jobId !== jobId.toLowerCase()))
      throw new Error('JOB_ID_INVALID');
    const id = await boss.send(queue.name, data, {
      db: fromKysely(trx),
      ...(jobId === undefined ? {} : { id: jobId }),
    });
    if (id === null && jobId !== undefined) return;
    if (id === null) throw new Error(`pg-boss did not create a job on ${queue.name}`);
  };
}
