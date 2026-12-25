import { useEffect } from 'react';
import { AccessibilityInfo, Platform } from 'react-native';

/**
 * Says these words to a screen reader when they come and each time they change. A live region does that on the web and on
 * Android; iOS does not have one, so there the words are announced.
 */
export function useToldToVoiceOver(words: string | undefined): void {
  useEffect(() => {
    if (Platform.OS === 'ios' && words !== undefined) AccessibilityInfo.announceForAccessibility(words);
  }, [words]);
}
