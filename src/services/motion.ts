export function prefersReducedMotion(): boolean {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/** Fait glisser un élément depuis son ancienne position vers sa place actuelle. */
export function slideFrom(element: Element | null | undefined, origin: DOMRect): void {
  if (!element || prefersReducedMotion()) return;
  const target = element.getBoundingClientRect();
  element.animate(
    [
      { transform: `translate(${origin.left - target.left}px, ${origin.top - target.top}px)` },
      { transform: "none" },
    ],
    { duration: 220, easing: "cubic-bezier(0.2, 0.8, 0.2, 1)" },
  );
}

/** Retient les éléments d’une liste par clé : Vue ne garantit pas l’ordre des refs d’un v-for. */
export function elementRegistry<Key>() {
  const elements = new Map<Key, Element>();
  return {
    get: (key: Key) => elements.get(key),
    set: (key: Key, element: unknown): void => {
      if (element instanceof Element) elements.set(key, element);
      else elements.delete(key);
    },
  };
}
