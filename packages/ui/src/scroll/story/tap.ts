import type { ViewProps } from 'react-native';

/** Native: a finger that goes down on the page and up again without scrolling it. A control inside takes its own press first. */
export const tapProps = (onTap: () => void): ViewProps => ({
  onStartShouldSetResponder: () => true,
  onResponderTerminationRequest: () => true,
  onResponderRelease: onTap,
});
