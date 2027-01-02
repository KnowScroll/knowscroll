import type { Job, JobResult, PgBoss } from 'pg-boss';
import { sanitiseError } from '../observability/sanitise.js';
import type { LogEvent } from '../observability/index.js';
import type { QueueDefinition } from './queues.js';

/** One pg-boss delivery of a job. Delivery is not permission to repeat a paid external call. */
export interface JobDelivery {
  readonly jobId: string;
  /** 0 on the first delivery; increases on each redelivery after a failure or lost claim. */
  readonly retryCount: number;
  readonly signal: AbortSignal;
}

/**
 * A worker consumer. Consumers are non-transactional: `handle` opens its own short transactions,
 * records its applied identity with its effects so redelivery is harmless, and never holds a
 * transaction across a network call (blueprint §19).
 */
export interface JobConsumer<Payload> {
  readonly queue: QueueDefinition<Payload>;
  handle(payload: Payload, delivery: JobDelivery): Promise<void>;
}

/** Pairs a queue with the use case that handles its jobs (one entry of a worker's registry). */
export function jobConsumer<Payload>(
  queue: QueueDefinition<Payload>,
  handle: (payload: Payload, delivery: JobDelivery) => Promise<void>,
): JobConsumer<Payload> {
  return { queue, handle };
}

/** Raised for a payload that does not match its queue's schema; redelivery cannot fix it. */
export class InvalidJobPayloadError extends Error {
  override readonly name = 'InvalidJobPayloadError';
  readonly code = 'INVALID_JOB_PAYLOAD';
}

/**
 * What pg-boss stores as a failed job's output: a stable code and the error class, never a
 * message, stack, cause or driver detail (D-017). pg-boss keeps job rows for days and dead letters
 * for two weeks; free text there would bypass the no-free-text rule.
 */
export interface JobFailureOutput {
  readonly failure: 'handler_failed' | 'invalid_payload';
  readonly errorClass: string;
  readonly code?: string;
}

/** The code-only failure record of `error` (see {@link JobFailureOutput}). */
export function jobFailureOutput(failure: JobFailureOutput['failure'], error: unknown): JobFailureOutput {
  const sanitised = sanitiseError(error);
  return {
    failure,
    errorClass: sanitised.errorClass,
    ...(sanitised.code === undefined ? {} : { code: sanitised.code }),
  };
}

/** The pg-boss instances that are stopping: a resting worker does not come back to them. */
const draining = new WeakSet<PgBoss>();

/**
 * Registers each consumer with pg-boss using the queue's declared consumer policy, settling every
 * job explicitly (pg-boss `perJobResults`):
 * - success → `completed`;
 * - a payload that does not match the queue's schema → `deadletter` at once (redelivery cannot fix
 *   it; it goes to `<queue>.dead` when the queue has one, otherwise fails terminally);
 * - a handler failure → `failed` with a code-only output, retried or dead-lettered by the queue's
 *   policy. The failure is logged once (sanitised, without the payload).
 *
 * When a worker looks for its next job depends on what the queue `reaches`:
 * - `own-database`: at once after a completed job, and as soon as a job is sent. After a failed job it
 *   goes back to polling.
 * - `provider`: as soon as a job is sent, but never earlier than one polling interval after it started
 *   its last one.
 */
export async function startConsumers(
  boss: PgBoss,
  consumers: readonly JobConsumer<unknown>[],
  logEvent: LogEvent,
): Promise<void> {
  const names = new Set<string>();
  for (const consumer of consumers) {
    const { queue } = consumer;
    if (names.has(queue.name)) throw new Error(`Two consumers for queue ${queue.name}`);
    names.add(queue.name);
    const settle = async (jobs: readonly Job<unknown>[]): Promise<JobResult[]> => {
      const results: JobResult[] = [];
      for (const job of jobs) {
        const parsed = queue.payload.safeParse(job.data);
        if (!parsed.success) {
          const error = new InvalidJobPayloadError(`Payload does not match ${queue.name}`);
          logEvent('jobs.job_failed', {
            queue: queue.name,
            jobId: job.id,
            retryCount: job.retryCount,
            reasonCode: 'invalid_payload',
            error,
          });
          results.push({ id: job.id, status: 'deadletter', output: jobFailureOutput('invalid_payload', error) });
          continue;
        }
        try {
          await consumer.handle(parsed.data, { jobId: job.id, retryCount: job.retryCount, signal: job.signal });
          results.push({ id: job.id, status: 'completed' });
        } catch (error) {
          logEvent('jobs.job_failed', {
            queue: queue.name,
            jobId: job.id,
            retryCount: job.retryCount,
            reasonCode: 'handler_failed',
            error,
          });
          results.push({ id: job.id, status: 'failed', output: jobFailureOutput('handler_failed', error) });
        }
      }
      return results;
    };
    const { localConcurrency, pollingIntervalSeconds, reaches } = queue.consumer;
    // One registration for each worker: pg-boss wakes or stops a single worker by its id, and `work` with a
    // `localConcurrency` above 1 returns only the first worker's id.
    const startWorker = async (): Promise<void> => {
      const workerId: string = await boss.work<unknown>(
        queue.name,
        {
          batchSize: 1,
          pollingIntervalSeconds,
          // pg-boss would poll a queue with notices only every 30 s, but a delayed job or a retry sends no notice.
          notifyPollingIntervalSeconds: pollingIntervalSeconds,
          perJobResults: true,
        },
        async (jobs) => {
          const startedAt = performance.now();
          const results = await settle(jobs);
          if (reaches === 'provider') void rest(workerId, startedAt);
          else if (results.every((result) => result.status === 'completed')) boss.notifyWorker(workerId);
          return results;
        },
      );
    };
    /** Takes a worker away once its job is settled, so that no notice reaches it, and starts one in its place when the interval is over. */
    const rest = async (workerId: string, startedAt: number): Promise<void> => {
      await boss.offWork(queue.name, { id: workerId, wait: true });
      const restMs = pollingIntervalSeconds * 1_000 - (performance.now() - startedAt);
      setTimeout(() => {
        if (!draining.has(boss)) void startWorker();
      }, restMs).unref();
    };
    for (let started = 0; started < localConcurrency; started += 1) await startWorker();
    logEvent('jobs.consumer_registered', { queue: queue.name, count: localConcurrency });
  }
}

/** Stops claiming new jobs and waits up to `timeoutMs` for running handlers, then closes pg-boss. */
export async function drainConsumers(
  boss: PgBoss,
  consumerCount: number,
  timeoutMs: number,
  logEvent: LogEvent,
): Promise<void> {
  logEvent('jobs.consumers_draining', { count: consumerCount });
  draining.add(boss);
  // `stop` closes the listener before it stops the workers, and until then a worker would go on taking jobs.
  const queues = new Set(boss.getWipData().map((worker) => worker.name));
  await Promise.all([...queues].map((name) => boss.offWork(name, { wait: false })));
  await boss.stop({ graceful: true, close: true, timeout: timeoutMs });
}
