import type { Provider, FactoryProvider } from '@nestjs/common';
import { jobConsumer, type JobConsumer } from '@knowscroll/backend/infrastructure/jobs';
import type { LogEvent } from '@knowscroll/backend/infrastructure/observability';
import { RUN_WATCHDOG, watchdogQueue, type RunWatchdog } from '@knowscroll/backend/modules/operator';
import { watchdogProviders } from '@knowscroll/backend/modules/operator/nest-providers';
import { DATABASE, LOG_EVENT } from '../tokens.js';

export const watchdogWiring: Provider[] = [...watchdogProviders({ database: DATABASE })];

export const watchdogConsumers: FactoryProvider = {
  provide: Symbol('worker.watchdogConsumers'),
  inject: [RUN_WATCHDOG, LOG_EVENT],
  useFactory: (runWatchdog: RunWatchdog, logEvent: LogEvent): readonly JobConsumer<unknown>[] => [
    // Every hour: the code-only health rules over `ops.watchdog`. An alert is a warn diagnostic with a code, a count and
    // the window; nothing is repaired and no person is named (D-411).
    jobConsumer(watchdogQueue, async () => {
      const { alerts, skipped } = await runWatchdog();
      for (const alert of alerts)
        logEvent('watchdog.alert', {
          reasonCode: alert.code,
          count: alert.count,
          windowSeconds: alert.windowSeconds,
          ...(alert.queue === undefined ? {} : { queue: alert.queue }),
          ...(alert.context === undefined ? {} : { context: alert.context }),
          ...(alert.outcome === undefined ? {} : { outcome: alert.outcome }),
        });
      for (const rule of skipped) logEvent('watchdog.rule_skipped', { reasonCode: rule });
    }),
  ],
};
