import { useEffect, useLayoutEffect, useRef, type CSSProperties, type ReactNode } from "react";

/**
 * Viewport entrance for Transportation groups. The wrapper is only "armed" (children held at opacity 0)
 * after this runs in the browser, so with no JavaScript, no IntersectionObserver or reduced motion the
 * content is simply visible. Children already on screen enter at once; the rest enter once, when they
 * scroll into view. Mark each child with {@link tmItem} for its place in the stagger.
 */
export function TransportReveal({ children, className, testId }: { children: ReactNode; className?: string; testId?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const element = ref.current;
    if (!element || !("IntersectionObserver" in window) || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const box = element.getBoundingClientRect();
    element.dataset.tmReveal = box.top < window.innerHeight * 0.92 && box.bottom > 0 ? "in" : "armed";
  }, []);
  useEffect(() => {
    const element = ref.current;
    if (!element || element.dataset.tmReveal !== "armed") return;
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      element.dataset.tmReveal = "in";
      observer.disconnect();
    }, { threshold: 0.06 });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  return <div ref={ref} className={className} data-testid={testId}>{children}</div>;
}

/** A child's place in the stagger, capped so long lists never wait. */
export const tmItem = (index: number) => ({ "data-tm-item": "", style: { "--tm-i": Math.min(index, 6) } as CSSProperties });
