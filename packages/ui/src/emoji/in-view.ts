const asked = new WeakMap<Element, (inView: boolean) => void>();
let watcher: IntersectionObserver | undefined;

/** Says whenever an element comes into view or leaves it. Where a browser cannot tell, it is always in view. */
export function watchView(element: Element, tell: (inView: boolean) => void): () => void {
  if (typeof IntersectionObserver === 'undefined') {
    tell(true);
    return () => undefined;
  }
  watcher ??= new IntersectionObserver(
    (changes) => {
      for (const change of changes) asked.get(change.target)?.(change.isIntersecting);
    },
    { rootMargin: '80px' },
  );
  const here = watcher;
  asked.set(element, tell);
  here.observe(element);
  return () => {
    asked.delete(element);
    here.unobserve(element);
  };
}
