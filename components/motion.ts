"use client";
import gsap from "gsap";
import { useEffect, useRef } from "react";

export const prefersReducedMotion = () =>
  typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Counts a number up or down when it changes. Shows the final value at once under reduced motion. */
export function useCountUp(value: number, format: (n: number) => string, from?: number) {
  const ref = useRef<HTMLSpanElement>(null);
  const shown = useRef(from ?? value);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (prefersReducedMotion() || shown.current === value) {
      el.textContent = format(value);
      shown.current = value;
      return;
    }
    const counter = { n: shown.current };
    const tween = gsap.to(counter, {
      n: value,
      duration: 0.8,
      ease: "power2.out",
      onUpdate: () => {
        el.textContent = format(counter.n);
      },
    });
    shown.current = value;
    return () => {
      tween.kill();
      el.textContent = format(value);
    };
  }, [value, format]);
  return ref;
}

/** Fades and lifts a screen in whenever `key` changes. Off under reduced motion. */
export function useScreenEnter(key: string) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || prefersReducedMotion()) return;
    const tween = gsap.fromTo(el, { autoAlpha: 0, y: 14 }, { autoAlpha: 1, y: 0, duration: 0.35, ease: "power2.out" });
    return () => {
      tween.kill();
      gsap.set(el, { clearProps: "all" });
    };
  }, [key]);
  return ref;
}
