const cleanups = new WeakMap<HTMLElement, () => void>();

/** Capture the old view before changing its contents. */
export function prepareTransition(element: HTMLElement, x: number, y: number): () => void {
  cleanups.get(element)?.();
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return () => {};
  const parent = element.parentElement;
  if (!parent || !element.offsetWidth) return () => {};
  const snapshot = element.cloneNode(true) as HTMLElement;
  snapshot.removeAttribute('id');
  snapshot.querySelectorAll('[id]').forEach((node) => {
    node.removeAttribute('id');
  });
  snapshot.setAttribute('aria-hidden', 'true');
  snapshot.dataset.transitionSnapshot = '';
  if (element instanceof HTMLCanvasElement) {
    (snapshot as HTMLCanvasElement).getContext('2d')?.drawImage(element, 0, 0);
  }
  Object.assign(snapshot.style, {
    position: 'absolute',
    left: `${element.offsetLeft}px`,
    top: `${element.offsetTop}px`,
    width: `${element.offsetWidth}px`,
    height: `${element.offsetHeight}px`,
    minHeight: '0',
    margin: '0',
    pointerEvents: 'none',
    zIndex: '1',
  });
  parent.append(snapshot);
  return () => {
    const options: KeyframeAnimationOptions = {
      duration: 360,
      easing: 'cubic-bezier(.22,.61,.36,1)',
    };
    const incoming = element.animate(
      [
        { transform: `translate(${x}px, ${y}px)`, opacity: 0 },
        { transform: 'translate(0, 0)', opacity: 1 },
      ],
      options,
    );
    const outgoing = snapshot.animate(
      [
        { transform: 'translate(0, 0)', opacity: 1 },
        { transform: `translate(${-x}px, ${-y}px)`, opacity: 0 },
      ],
      options,
    );
    const cleanup = () => {
      incoming.cancel();
      outgoing.cancel();
      snapshot.remove();
      if (cleanups.get(element) === cleanup) cleanups.delete(element);
    };
    cleanups.set(element, cleanup);
    void incoming.finished.then(cleanup, cleanup);
  };
}
