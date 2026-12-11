import { useEffect, useState } from 'react';
import { appearanceAttribute } from '@knowscroll/design-tokens';

/** Whether the page is in its Dark appearance (the app names it on the root, `data-ks-appearance`), following changes. */
export function useDarkAppearance(): boolean {
  const read = (): boolean =>
    typeof document !== 'undefined' && document.documentElement.getAttribute(appearanceAttribute) === 'dark';
  const [dark, setDark] = useState(read);
  useEffect(() => {
    const watch = new MutationObserver(() => setDark(read()));
    watch.observe(document.documentElement, { attributes: true, attributeFilter: [appearanceAttribute] });
    return () => watch.disconnect();
  }, []);
  return dark;
}
