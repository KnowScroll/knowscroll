import { View } from 'react-native';

interface ScrollingView {
  readonly props: { readonly testID?: string };
  scrollTop: number;
  scrollLeft: number;
}

/**
 * Gives every View of the test file that calls it the scroll listeners of a browser element, which a Jest view lacks, so
 * that the stage's scroll guard can be seen at work. The answer scrolls the view with `testID` 900 points down, as a far
 * focus would, and says where it stands afterwards: still 900 where nobody listens.
 */
export function scrollableViews(): (testID: string) => number {
  const heard = new Map<string, { readonly view: ScrollingView; readonly listener: () => void }>();
  Object.assign(View.prototype, {
    addEventListener(this: ScrollingView, type: string, listener: () => void) {
      const id = this.props.testID;
      if (type === 'scroll' && id !== undefined) heard.set(id, { view: this, listener });
    },
    removeEventListener: () => undefined,
  });
  return (testID) => {
    const guarded = heard.get(testID);
    if (guarded === undefined) return 900;
    guarded.view.scrollTop = 900;
    guarded.listener();
    return guarded.view.scrollTop;
  };
}
