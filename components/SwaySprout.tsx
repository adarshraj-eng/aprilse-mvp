"use client";
import { useEffect, useRef } from "react";
import { Sprout } from "./Logo";
import { prefersReducedMotion, swayFrames } from "./motion";

/** A random number between a and b. */
const between = (a: number, b: number) => a + Math.random() * (b - a);

/**
 * The header sprout, swaying gently from its base now and then, at random moments and by a random
 * amount, like a plant in a light breeze. Still under reduced motion, while the opening animation
 * is on, and while the tab isn't visible.
 */
export function SwaySprout({ height = 26 }: { height?: number }) {
  const ref = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el || prefersReducedMotion()) return;
    let timer = 0;
    let sway: Animation | null = null;
    const next = (min: number, max: number) => {
      timer = window.setTimeout(swayOnce, between(min, max));
    };
    const swayOnce = () => {
      const busy = document.hidden || document.documentElement.classList.contains("splashing");
      if (!busy && el.getBoundingClientRect().width > 0) {
        const tilt = between(4, 8) * (Math.random() < 0.5 ? -1 : 1);
        sway = el.animate(swayFrames(tilt, between(1.5, 2.2)), { duration: between(2200, 3000) });
      }
      next(4000, 10000);
    };
    next(2500, 5000);
    return () => {
      window.clearTimeout(timer);
      sway?.cancel();
    };
  }, []);

  return (
    <span className="sway-sprout" style={{ width: Math.round((height * 35) / 41), height }}>
      {/* Drawn at twice the size and scaled down, so it has pixels to spare while it turns. */}
      <span className="sway-big">
        <span ref={ref}>
          <Sprout height={height * 2} />
        </span>
      </span>
    </span>
  );
}
