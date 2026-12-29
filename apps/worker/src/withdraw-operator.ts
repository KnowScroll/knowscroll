import type { LogEvent } from '@knowscroll/backend/infrastructure/observability';
import { withdrawScroll } from '@knowscroll/backend/modules/content/nest-providers';
import { parseAssetId, parseRevision, withContentDatabase } from './content-operator.js';

type Print = (result: Record<string, unknown>) => void;

/**
 * `content withdraw --asset <id> --revision <n> [--apply]`: takes a released Scroll down, whoever released it and in whatever format it is stored
 * (#1130). Without `--apply` it only says what it would do. Records who and when. What people read, kept and said about it stays.
 */
export function withdrawScrollCommand(
  options: {
    readonly asset: string | undefined;
    readonly revision: string | undefined;
    readonly apply: boolean;
    readonly decidedBy: string;
  },
  print: Print,
  logEvent: LogEvent,
): Promise<number> {
  const assetId = parseAssetId(options.asset);
  const revision = parseRevision(options.revision);
  if (assetId === undefined || revision === undefined) {
    print({ result: 'usage', usage: 'content withdraw --asset <uuid> --revision <n> [--apply]' });
    return Promise.resolve(2);
  }
  return withContentDatabase('withdraw_failed', logEvent, async (db) => {
    const result = await withdrawScroll(db, {
      assetId,
      revision,
      withdrawnBy: options.decidedBy,
      dryRun: !options.apply,
    });
    const { kind, ...rest } = result;
    if (options.apply)
      logEvent('content.scroll_withdrawn', {
        severity: kind === 'refused' ? 'warn' : 'info',
        outcome: kind,
        revision,
        ...(result.kind === 'refused' ? { reasonCode: result.reason } : {}),
      });
    print({ command: 'content withdraw', dryRun: !options.apply, result: kind, ...rest });
    return kind === 'refused' ? 2 : 0;
  });
}
