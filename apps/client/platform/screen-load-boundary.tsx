import type { ReactElement } from 'react';

/** Native ships every screen inside the app, so none can fail to arrive (`screen-load-boundary.web.tsx`). */
export const screenLoadLayout = ({ children }: { readonly children: ReactElement }): ReactElement => children;
