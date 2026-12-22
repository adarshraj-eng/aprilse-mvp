"use client";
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
 * the glide uses the browser's own animations once the code has loaded, ending in a short crossfade. Tap or press a key to skip. Under reduced motion the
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
    const timers: number[] = [];
    const finish = () => {
      if (finished) return;
      finished = true;
      timers.forEach((t) => window.clearTimeout(t));
      html.classList.remove("splashing");
      setDone(true);
    };
    // Safety net: whatever happens (a screen that isn't drawing, a stalled animation), the splash
    // never blocks the page for more than a few seconds.
    timers.push(window.setTimeout(finish, 6000));

    // On a very slow connection the no-code fallback may already be fading the splash: let it go.
    const fallback = el.getAnimations().find((x) => (x as CSSAnimation).animationName === "splash-fallback");
    if (fallback && Number(fallback.currentTime ?? 0) >= 3000) {
      finish();
      return;
    }
    el.style.animation = "none"; // the code has loaded, so the fallback isn't needed
    html.classList.add("splashing"); // hides the header logo until the splash lands on it

    // All motion here uses the browser's own animations (transform and opacity), which run smoothly
    // even while the page is still busy setting itself up.
    const fadeOut = (duration: number, delay = 0) =>
      el.animate([{ opacity: 1 }, { opacity: 0 }], { duration, delay, easing: "ease-out", fill: "forwards" }).finished.then(finish, finish);

    // The logo shrinks and glides onto the header logo while the dark background fades away,
    // then crossfades with it, so there's no jump when the real header logo takes over.
    const flyIn = () => {
      if (finished) return;
      const target = headerLogo();
      if (!target) return void fadeOut(350);
      const from = lock.getBoundingClientRect();
      const to = target.getBoundingClientRect();
      const dx = to.left + to.width / 2 - (from.left + from.width / 2);
      const dy = to.top + to.height / 2 - (from.top + from.height / 2);
      const scale = to.width / from.width;
      bg.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 520, delay: 120, easing: "ease-out", fill: "forwards" });
      const glide = lock.animate(
        [{ transform: "translate(0px, 0px) scale(1)" }, { transform: `translate(${dx}px, ${dy}px) scale(${scale})` }],
        { duration: 820, easing: "cubic-bezier(0.65, 0, 0.35, 1)", fill: "forwards" },
      );
      glide.finished.then(() => {
        if (finished) return;
        html.classList.remove("splashing");
        target.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 200, easing: "ease-out" });
        lock.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 200, easing: "ease-out", fill: "forwards" }).finished.then(finish, finish);
      }, finish);
    };

    if (prefersReducedMotion()) fadeOut(300, 600);
    else {
      // Glide once the word has slid out (at once if that happened before the code loaded).
      const later = () => timers.push(window.setTimeout(flyIn, 250));
      const slide = text.getAnimations()[0];
      if (slide) slide.finished.then(later, later);
      else later();
    }

    // Tap, click or any key skips straight to the page.
    const skip = () => {
      if (finished) return;
      fadeOut(200);
    };
    el.addEventListener("pointerdown", skip);
    window.addEventListener("keydown", skip);
    return () => {
      timers.forEach((t) => window.clearTimeout(t));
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
        {/* Each part is its own drawing: browsers only keep a move smooth while the page loads when it is on a whole element, not inside an SVG. */}
        <span className="splash-sprout">
          <span className="splash-plant">
            <svg className="splash-stem" viewBox={sprout.viewBox} focusable="false">
              <path d={sprout.stem} stroke={LOGO.lime} strokeWidth={5} strokeLinecap="round" fill="none" />
            </svg>
            <svg className="splash-leaf-r" viewBox={sprout.viewBox} focusable="false">
              <path d={sprout.leafRight} fill={LOGO.lime} />
            </svg>
            <svg className="splash-leaf-l" viewBox={sprout.viewBox} focusable="false">
              <path d={sprout.leafLeft} fill={LOGO.lime} fillOpacity={0.75} />
            </svg>
          </span>
        </span>
        <span className="splash-text-wrap">
          <span className="splash-text">
            april<span>se</span>
          </span>
        </span>
      </div>
    </div>
  );
}
