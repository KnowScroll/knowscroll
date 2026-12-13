import { printed } from '@knowscroll/design-tokens';

/**
 * The colour a person keeps in a room's words and menus: one of two, picked from their own public ID so a name never
 * changes colour and never says anything about the person. It is only ever beside their name.
 */
export function personColourOf(personId: string): string {
  return Number.parseInt(personId.slice(-1), 16) % 2 === 0 ? printed.accent : printed.freshInk;
}
