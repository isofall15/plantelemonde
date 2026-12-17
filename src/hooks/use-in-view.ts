import { useEffect, useState, type RefObject } from "react";

/** Devient vrai la première fois que l'élément entre dans l'écran, et le reste. */
export function useInView(target: RefObject<Element | null>): boolean {
  const [seen, setSeen] = useState(false);

  useEffect(() => {
    const element = target.current;
    if (!element || seen) return;
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting)) setSeen(true);
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, [target, seen]);

  return seen;
}
