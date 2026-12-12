import { talkFailure } from './talk-failure';

/** Runs one command under the intent's command ID: a definitive answer retires it, an unknown one keeps it, so a retry is the same command. */
export function intentRunner(newId: () => string) {
  const intents = new Map<string, string>();
  return async function run<T>(
    intent: string,
    send: (commandId: string) => Promise<T>,
  ): Promise<
    | { readonly kind: 'ok'; readonly value: T }
    | { readonly kind: 'refused' }
    | { readonly kind: 'offline' }
    | { readonly kind: 'ended' }
  > {
    const commandId = intents.get(intent) ?? newId();
    intents.set(intent, commandId);
    try {
      const value = await send(commandId);
      intents.delete(intent);
      return { kind: 'ok', value };
    } catch (error) {
      const failure = talkFailure(error);
      if (failure === 'ended') return { kind: 'ended' };
      if (failure === 'offline') return { kind: 'offline' };
      intents.delete(intent);
      return { kind: 'refused' };
    }
  };
}
