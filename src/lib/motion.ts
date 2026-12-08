import { useEffect, useRef, useState } from "react";

// One easing for every transition on the page: slow, fast, slow.
export const DURATION = 700;
export const EASE = "cubic-bezier(0.65, 0, 0.35, 1)";
export const easeInOutCubic = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
export const reducedMotion = () =>
  typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

// Tween a list of numbers to new targets.
export function useTween(targets: number[], duration = DURATION): number[] {
  const [values, setValues] = useState(targets);
  const from = useRef(targets);
  const key = targets.join("|");
  useEffect(() => {
    if (reducedMotion()) {
      from.current = targets;
      setValues(targets);
      return;
    }
    const start = performance.now();
    const origin = from.current;
    let frame = 0;
    const step = (now: number) => {
      const t = Math.min(1, (now - start) / duration);
      const e = easeInOutCubic(t);
      const v = targets.map((x, i) => (origin[i] ?? x) + (x - (origin[i] ?? x)) * e);
      from.current = v;
      setValues(v);
      if (t < 1) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return values;
}

// True once the element has scrolled into view.
export function useInView<T extends Element>(threshold = 0.3) {
  const ref = useRef<T>(null);
  const [seen, setSeen] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el || seen) return;
    const io = new IntersectionObserver(([e]) => e.isIntersecting && setSeen(true), { threshold });
    io.observe(el);
    return () => io.disconnect();
  }, [seen, threshold]);
  return [ref, seen] as const;
}
