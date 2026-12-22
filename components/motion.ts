"use client";
import gsap from "gsap";
import { useLayoutEffect, useRef, type CSSProperties } from "react";

// House rule for motion: move things with transform and opacity only. The graphics chip draws those at the
// screen's full frame rate and between whole pixels, even while the page is busy. Animating width, height,
// left or a shadow makes the browser redo the page on every frame and jump a whole pixel at a time.

export const prefersReducedMotion = () =>
  typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** The fill of a bar inside a clipped track: a full-width fill slid to `percent`, so it glides and keeps its round end. */
export function fill(percent: number): CSSProperties {
  const p = Number.isFinite(percent) ? Math.min(100, Math.max(0, percent)) : 0;
  return { width: "100%", transform: `translateX(${+(p - 100).toFixed(3)}%)` };
}

/**
 * Counts a number up or down when it changes. Shows the final value at once under reduced motion.
 * The room for the widest number is held while it counts, so nothing beside it shifts.
 */
export function useCountUp(value: number, format: (n: number) => string, from?: number) {
  const ref = useRef<HTMLSpanElement>(null);
  const shown = useRef(from ?? value);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (prefersReducedMotion() || shown.current === value) {
      el.textContent = format(value);
      shown.current = value;
      return;
    }
    const counter = { n: shown.current };
    let text = format(counter.n);
    const release = () => {
      el.style.display = "";
      el.style.minWidth = "";
    };
    el.style.display = "inline-block";
    el.textContent = format(value);
    const end = el.offsetWidth;
    el.textContent = text;
    el.style.minWidth = `${Math.max(end, el.offsetWidth)}px`;
    const tween = gsap.to(counter, {
      n: value,
      duration: 0.8,
      ease: "power2.out",
      onUpdate: () => {
        const next = format(counter.n);
        if (next !== text) el.textContent = text = next;
      },
      onComplete: release,
    });
    shown.current = value;
    return () => {
      tween.kill();
      el.textContent = format(value);
      release();
    };
  }, [value, format]);
  return ref;
}

/** Fades and lifts a screen in whenever `key` changes, from its very first frame. Off under reduced motion. */
export function useScreenEnter(key: string) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || prefersReducedMotion() || typeof el.animate !== "function") return;
    const enter = el.animate(
      [
        { opacity: 0, transform: "translateY(12px)" },
        { opacity: 1, transform: "none" },
      ],
      { duration: 320, easing: "cubic-bezier(0.2, 0.7, 0.2, 1)" },
    );
    return () => enter.cancel();
  }, [key]);
  return ref;
}

/** Keyframes for a plant nudged by a breeze: it swings and settles, with no change of pace in between. */
export function swayFrames(tilt: number, swings: number, steps = 60): Keyframe[] {
  return Array.from({ length: steps + 1 }, (_, i) => {
    const t = i / steps;
    // Starts and ends at rest, leans most about a third of the way in, then settles.
    const strength = Math.sin(Math.PI * t ** 0.6) ** 2;
    return { transform: `rotate(${(tilt * strength * Math.sin(2 * Math.PI * swings * t)).toFixed(3)}deg)` };
  });
}
