import type { ViewProps } from 'react-native';
import { webProps } from '../../display/web-only';

const CONTROLS = 'a,button,input,textarea,[role="button"],[role="link"],[role="slider"],[data-ks-no-ask]';

/** Web: a click on the page itself. A press on a control, and the end of a selection, are not one. */
export function tapProps(onTap: () => void): ViewProps {
  return webProps({
    onClick: (event) => {
      if (event.target instanceof Element && event.target.closest(CONTROLS) !== null) return;
      if (window.getSelection()?.isCollapsed === false) return;
      onTap();
    },
  });
}
