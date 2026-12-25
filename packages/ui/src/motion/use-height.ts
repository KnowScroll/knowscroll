import type { Ref } from 'react';
import type { HostInstance, ViewProps } from 'react-native';

/** What to spread on the view whose height is wanted. */
export type HeightProps = Pick<ViewProps, 'onLayout'> & { readonly ref?: Ref<HostInstance> };

/** Tells the height of the view its answer is spread on: when that view is first there, and each time it changes. */
export function useHeight(onHeight: (height: number) => void): HeightProps {
  return { onLayout: (event) => onHeight(event.nativeEvent.layout.height) };
}
