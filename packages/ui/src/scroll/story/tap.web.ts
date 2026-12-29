import type { MouseEvent } from 'react';
import type { ViewProps } from 'react-native';

const CONTROLS = 'a,button,input,textarea,[role="button"],[role="link"],[role="slider"],[data-ks-no-ask]';

/** Web: a click on the page itself. A press on a control, and the end of a selection, are not one. */
export function tapProps(onTap: () => void): ViewProps {
  return {
    onClick: (event: MouseEvent<HTMLElement>) => {
      if (event.target instanceof Element && event.target.closest(CONTROLS) !== null) return;
      if (window.getSelection()?.isCollapsed === false) return;
      onTap();
    },
  } as object;
}
