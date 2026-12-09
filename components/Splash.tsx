"use client";
import gsap from "gsap";
import { useEffect, useRef, useState } from "react";
import { LOGO } from "@/lib/logo";
import { prefersReducedMotion } from "./motion";

/** The header logo the splash flies into: whichever one is on screen. */
function headerLogo(): HTMLElement | null {
  const all = [...document.querySelectorAll<HTMLElement>(".topbar .wordmark, .nav-brand .wordmark")];
  return all.find((el) => el.getBoundingClientRect().width > 0) ?? null;
}

/**
 * Opening animation on every full load (first open or refresh): the sprout's stem grows, its two leaves
 * grow out, it sways once, "aprilse" slides out of it to the right, then the logo flies into its place
 * in the header. The growing runs in CSS from the first paint, so it doesn't wait for the page's code;
 * the flight uses GSAP once the code has loaded. Tap or press a key to skip. Under reduced motion the
 * logo shows briefly without moving. The overlay is a scaled copy of the header logo, so it lands exactly.
 */
export function Splash() {
  const [done, setDone] = useState(false);
  const root = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = root.current;
    if (!el) return;
    const html = document.documentElement;
    const lock = el.querySelector<HTMLElement>(".splash-lock")!;
    const bg = el.querySelector<HTMLElement>(".splash-bg")!;
    const text = el.querySelector<HTMLElement>(".splash-text")!;
    let finished = false;
    const tweens: gsap.core.Animation[] = [];
    // Safety net: whatever happens (a screen that isn't drawing, a stalled animation), the splash
    // never blocks the page for more than a few seconds.
    let safety = 0;
    const finish = () => {
      if (finished) return;
      finished = true;
      window.clearTimeout(safety);
      tweens.forEach((t) => t.kill());
      html.classList.remove("splashing");
      setDone(true);
    };
    safety = window.setTimeout(finish, 6000);

    // On a very slow connection the no-code fallback may already be fading the splash: let it go.
    const fallback = el.getAnimations().find((a) => (a as CSSAnimation).animationName === "splash-fallback");
    if (fallback && Number(fallback.currentTime ?? 0) >= 3000) {
      finish();
      return;
    }
    el.style.animation = "none"; // the code has loaded, so the fallback isn't needed
    html.classList.add("splashing"); // hides the header logo until the splash lands on it
    const fadeOut = (duration: number, delay = 0) => tweens.push(gsap.to(el, { autoAlpha: 0, duration, delay, onComplete: finish }));

    // The logo shrinks and moves onto the header logo while the dark background fades away.
    const flyIn = () => {
      if (finished) return;
      const target = headerLogo();
      if (!target) return fadeOut(0.35);
      const from = lock.getBoundingClientRect();
      const to = target.getBoundingClientRect();
      tweens.push(
        gsap.to(bg, { autoAlpha: 0, duration: 0.45, delay: 0.1, ease: "power1.out" }),
        gsap.to(lock, {
          x: to.left + to.width / 2 - (from.left + from.width / 2),
          y: to.top + to.height / 2 - (from.top + from.height / 2),
          scale: to.width / from.width,
          duration: 0.65,
          ease: "power3.inOut",
          onComplete: finish,
        }),
      );
    };

    if (prefersReducedMotion()) fadeOut(0.3, 0.6);
    else {
      // Fly once the word has slid out (at once if that happened before the code loaded).
      const slide = text.getAnimations()[0];
      if (slide) slide.finished.then(() => tweens.push(gsap.delayedCall(0.25, flyIn)), () => {});
      else tweens.push(gsap.delayedCall(0.25, flyIn));
    }

    // Tap, click or any key skips straight to the page.
    const skip = () => {
      if (finished) return;
      tweens.forEach((t) => t.kill());
      fadeOut(0.2);
    };
    el.addEventListener("pointerdown", skip);
    window.addEventListener("keydown", skip);
    return () => {
      window.clearTimeout(safety);
      tweens.forEach((t) => t.kill());
      el.removeEventListener("pointerdown", skip);
      window.removeEventListener("keydown", skip);
      html.classList.remove("splashing");
    };
  }, []);

  if (done) return null;
  const { sprout } = LOGO;
  return (
    <div ref={root} className="splash" aria-hidden="true">
      <div className="splash-bg" />
      <div className="splash-lock">
        <svg className="splash-sprout" viewBox={sprout.viewBox} focusable="false">
          <g className="splash-plant">
            <path className="splash-stem" d={sprout.stem} stroke={LOGO.lime} strokeWidth={5} strokeLinecap="round" fill="none" />
            <path className="splash-leaf-r" d={sprout.leafRight} fill={LOGO.lime} />
            <path className="splash-leaf-l" d={sprout.leafLeft} fill={LOGO.lime} fillOpacity={0.75} />
          </g>
        </svg>
        <span className="splash-text-wrap">
          <span className="splash-text">
            april<span>se</span>
          </span>
        </span>
      </div>
    </div>
  );
}
