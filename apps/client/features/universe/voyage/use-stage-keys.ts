/** The stage's keys on a phone: there is no keyboard to hear (`use-stage-keys.web.ts` is the web's). */
export function useStageKeys(
  _take: (name: string) => boolean,
  _enabled: boolean,
  _screen: () => HTMLElement | null,
): void {
  // Nothing to listen to.
}
