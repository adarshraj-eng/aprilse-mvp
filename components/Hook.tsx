"use client";
import { useCallback, useEffect, useRef } from "react";
import { rupees } from "@/lib/format";
import type { Hook as HookData } from "@/lib/hook";
import type { Lang } from "@/lib/personas";
import { Icon } from "./Icon";
import { fill, prefersReducedMotion, useCountUp } from "./motion";
import { pick } from "./ui";

/**
 * Full-screen hook shown once, right after "Looks right": the one number that matters.
 * On "Show me how" the card shrinks and flies into the header pill (#status-pill), where the number stays.
 */
export function Hook({
  hook,
  lang,
  onLeave,
  onDone,
}: {
  hook: HookData;
  lang: Lang;
  /** The button was pressed: open the next screen underneath. */
  onLeave: () => void;
  /** The card has landed: take this screen away. */
  onDone: () => void;
}) {
  const t = pick(lang);
  const card = useRef<HTMLDivElement>(null);
  const bg = useRef<HTMLDivElement>(null);
  const leaving = useRef(false);
  const fmt = useCallback((n: number) => rupees(Math.round(n)), []);
  // Counts up from zero when the screen opens.
  const amountRef = useCountUp(hook.amount, fmt, 0);

  const finish = () => {
    if (leaving.current) return;
    leaving.current = true;
    // The next screen is built first, out of sight behind this one, so nothing heavy happens while things move.
    onLeave();
    const el = card.current;
    if (!el || !bg.current || prefersReducedMotion() || typeof el.animate !== "function") {
      onDone();
      return;
    }
    requestAnimationFrame(() => requestAnimationFrame(fly));
  };
  /** The card shrinks into the header pill while the dark background fades; the pill gives a small bounce as it lands. */
  const fly = () => {
    const el = card.current;
    const back = bg.current;
    if (!el || !back) return onDone();
    const target = document.getElementById("status-pill");
    const a = el.getBoundingClientRect();
    const b = target?.getBoundingClientRect();
    const to =
      b && b.width > 0
        ? `translate(${b.left + b.width / 2 - (a.left + a.width / 2)}px, ${b.top + b.height / 2 - (a.top + a.height / 2)}px) scale(${Math.min(b.width / a.width, b.height / a.height)})`
        : "translateY(16px)";
    back.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 460, delay: 60, easing: "ease-in-out", fill: "both" });
    el.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 240, delay: 190, easing: "ease-in-out", fill: "both" });
    const flight = el.animate([{ transform: "none" }, { transform: to }], { duration: 600, easing: "cubic-bezier(0.5, 0, 0.15, 1)", fill: "forwards" });
    window.setTimeout(() => {
      target?.classList.add("pill-catch");
      window.setTimeout(() => target?.classList.remove("pill-catch"), 700);
    }, 430);
    flight.finished.then(onDone, onDone);
  };

  // Escape works like the button, so a keyboard user is never stuck on this screen.
  const finishRef = useRef(finish);
  useEffect(() => {
    finishRef.current = finish;
  });
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") finishRef.current();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const max = hook.bars ? Math.max(1, hook.bars.now) : 1;
  return (
    <div className="hook" role="dialog" aria-modal="false" aria-labelledby="hook-title">
      <div ref={bg} className="hook-bg" />
      <div ref={card} className={`hook-card hook-${hook.colour}`}>
        <p className="eyebrow">{hook.eyebrow[lang]}</p>
        <p className="hook-amount" aria-hidden="true">
          <span ref={amountRef}>{rupees(0)}</span>
          {hook.per && <small>{hook.per === "year" ? t("/year", "/साल") : t("/month", "/महीना")}</small>}
        </p>
        <h1 id="hook-title" className="hook-title">
          {hook.title[lang]}
        </h1>
        <p className="hook-body">{hook.body[lang]}</p>
        {hook.bars && (
          <div className="hook-bars" role="img" aria-label={t(`Tax a year: ${rupees(hook.bars.now)} now, ${rupees(hook.bars.after)} after`, `साल का टैक्स: अभी ${rupees(hook.bars.now)}, बाद में ${rupees(hook.bars.after)}`)}>
            <div className="hook-bar-row">
              <span>{t("Tax now", "अभी टैक्स")}</span>
              <span className="hook-track">
                <i className="now" style={fill(100)} />
              </span>
              <b>{rupees(hook.bars.now)}</b>
            </div>
            <div className="hook-bar-row">
              <span>{t("After", "बाद में")}</span>
              <span className="hook-track">
                <i className="after" style={fill(Math.max(3, (hook.bars.after / max) * 100))} />
              </span>
              <b className="lime">{rupees(hook.bars.after)}</b>
            </div>
          </div>
        )}
        <div className="hook-actions">
          <button type="button" className="primary wide" onClick={finish} autoFocus>
            {hook.cta[lang]}
            <Icon name="next" />
          </button>
        </div>
        <p className="muted small">{t("AprilSe suggests, you decide. Estimates for 2026-27; a CA can confirm.", "AprilSe सुझाव देता है, फ़ैसला आपका। 2026-27 के अनुमान; CA पुष्टि कर सकता है।")}</p>
      </div>
    </div>
  );
}
