"use client";
import { useCallback, useEffect, useRef } from "react";
import { rupees } from "@/lib/format";
import type { Hook as HookData } from "@/lib/hook";
import type { Lang } from "@/lib/personas";
import { Icon } from "./Icon";
import { prefersReducedMotion, useCountUp } from "./motion";
import { pick } from "./ui";

/**
 * Full-screen hook shown once, right after "Looks right": the one number that matters.
 * On "Show me how" the card shrinks and flies into the header pill (#status-pill), where the number stays.
 */
export function Hook({ hook, lang, onDone }: { hook: HookData; lang: Lang; onDone: () => void }) {
  const t = pick(lang);
  const card = useRef<HTMLDivElement>(null);
  const leaving = useRef(false);
  const fmt = useCallback((n: number) => rupees(Math.round(n)), []);
  // Counts up from zero when the screen opens.
  const amountRef = useCountUp(hook.amount, fmt, 0);

  const finish = () => {
    if (leaving.current) return;
    leaving.current = true;
    const el = card.current;
    const target = document.getElementById("status-pill");
    if (!el || !target || prefersReducedMotion() || typeof el.animate !== "function") {
      onDone();
      return;
    }
    const a = el.getBoundingClientRect();
    const b = target.getBoundingClientRect();
    const dx = b.left + b.width / 2 - (a.left + a.width / 2);
    const dy = b.top + b.height / 2 - (a.top + a.height / 2);
    const scale = Math.max(0.06, b.width / a.width);
    const anim = el.animate(
      [
        { transform: "translate(0,0) scale(1)", opacity: 1, borderRadius: "28px" },
        { transform: `translate(${dx}px, ${dy}px) scale(${scale})`, opacity: 0.2, borderRadius: "100px" },
      ],
      { duration: 650, easing: "cubic-bezier(.6,0,.3,1)", fill: "forwards" },
    );
    target.classList.add("pill-catch");
    anim.onfinish = () => {
      onDone();
      window.setTimeout(() => target.classList.remove("pill-catch"), 900);
    };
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
              <span className="hook-bar now" style={{ width: "100%" }} />
              <b>{rupees(hook.bars.now)}</b>
            </div>
            <div className="hook-bar-row">
              <span>{t("After", "बाद में")}</span>
              <span className="hook-bar after" style={{ width: `${Math.max(3, (hook.bars.after / max) * 100)}%` }} />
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
