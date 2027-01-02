import type { Page, WebSocketRoute } from '@playwright/test';
import { pairConversation, type Who } from './talk-pair-fixture';

/**
 * The live connection of the two people of `talk-pair-fixture`, without a backend: it speaks just enough of Socket.IO for
 * the app to connect, answers every command with `{ ok: true }` as the server does, and passes one person's typing on to
 * the other (D-507). Whether it may be passed on is the real server's rule, proven in its own integration tests.
 */
export function livePair() {
  const lines: Record<Who, Set<WebSocketRoute>> = { asha: new Set(), ravi: new Set() };
  const joins: Record<Who, number> = { asha: 0, ravi: 0 };
  /** Every typing signal the apps sent, as they sent it. */
  const said: { who: Who; body: unknown }[] = [];
  const tell = (who: Who, event: string, body: unknown) => {
    for (const line of lines[who]) line.send(`42${JSON.stringify([event, body])}`);
  };
  const hear = (who: Who) => tell(who, 'friend_typing', { conversationId: pairConversation(who).conversationId });
  return {
    said,
    /** Their app is told that the other one is writing. */
    hear,
    /** Their app is connected and has asked for its hints. */
    connected: (who: Who) => lines[who].size > 0,
    /** How many times their app has connected so far: a page that is opened again connects again. */
    joined: (who: Who) => joins[who],
    /** Something changed on the server: their app reads again. */
    refresh: (who: Who) => tell(who, 'scope_resync', {}),
    /** Before the page opens. */
    async join(page: Page, who: Who) {
      await page.routeWebSocket(/\/socket\.io\//, (line) => {
        line.onMessage((raw) => {
          const words = raw.toString();
          if (words.startsWith('40')) {
            line.send('40{"sid":"ci"}');
            return;
          }
          const [, ack = '', event] = /^42(\d*)(\[.*\])$/s.exec(words) ?? [];
          if (event === undefined) return;
          if (ack !== '') line.send(`43${ack}[{"ok":true}]`);
          const [name, body] = JSON.parse(event) as [string, unknown];
          if (name === 'subscribe_scope') {
            lines[who].add(line);
            joins[who] += 1;
          }
          if (name !== 'conversation_typing') return;
          said.push({ who, body });
          hear(who === 'asha' ? 'ravi' : 'asha');
        });
        line.onClose(() => lines[who].delete(line));
        line.send('0{"sid":"ci","upgrades":[],"pingInterval":25000,"pingTimeout":20000,"maxPayload":1000000}');
      });
    },
  };
}
