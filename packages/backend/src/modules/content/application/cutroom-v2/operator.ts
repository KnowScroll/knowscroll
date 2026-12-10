import { makeAdoptTest } from './adopt-test.js';
import { makeFollow } from './follow.js';
import { makeOrder } from './order.js';
import { makeResend } from './resend.js';
import { importCut } from './import.js';
import type { CutroomV2Ports } from './ports.js';
import { publishAttempt } from './publish.js';
import { makeStatus } from './status.js';
import { makeWriteOff } from './write-off.js';

/**
 * The commands an operator runs to order a Reel from cutroom-v2 and bring its cut into a world: `order`, `resend`, `follow`, `import`, `publish`, `status`, `write-off`, and
 * (CI and local only) `adopt-test`. Each is safe to repeat; none keeps a lock, a transaction or a promise open across a call to
 * cutroom-v2, a file copy or ffprobe.
 */
export function makeCutroomV2Operator(ports: CutroomV2Ports) {
  return {
    order: makeOrder(ports),
    resend: makeResend(ports),
    follow: makeFollow(ports),
    import: (command: { readonly attemptId: string }) => importCut(ports, command.attemptId),
    publish: (command: { readonly attemptId: string }) => publishAttempt(ports, command.attemptId),
    status: makeStatus(ports),
    writeOff: makeWriteOff(ports),
    adoptTest: makeAdoptTest(ports),
  };
}

export type CutroomV2Operator = ReturnType<typeof makeCutroomV2Operator>;
