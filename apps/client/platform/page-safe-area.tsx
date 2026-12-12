import type { ReactNode } from 'react';

/** Native: the system's own safe-area insets are already in the tree (`SafeAreaProvider`); nothing to add. */
export function PageSafeArea({ children }: { readonly children: ReactNode }): ReactNode {
  return children;
}
