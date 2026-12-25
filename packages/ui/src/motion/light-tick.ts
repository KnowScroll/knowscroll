import { impactAsync, ImpactFeedbackStyle } from 'expo-haptics';

/**
 * The small tick a phone gives when a message lifts, a reaction lands, a reply catches, a message is sent or a call
 * locks. A phone without it, or with it turned off, refuses the call: that is fine and is not reported.
 */
export function lightTick(): void {
  impactAsync(ImpactFeedbackStyle.Light).catch(() => undefined);
}
