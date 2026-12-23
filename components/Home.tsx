"use client";
import { useMemo, type ReactNode } from "react";
import { rupees } from "@/lib/format";
import { forYou } from "@/lib/foryou";
import type { PaydaySummary, Screen } from "@/lib/payday";
import type { Lang, Persona } from "@/lib/personas";
import { ForYou } from "./ForYou";
import { Icon, type IconName } from "./Icon";
import { fill, useCountUp } from "./motion";
import { pick } from "./ui";

/** A change the employee approved, shown on Home so they always know where things stand. */
export type SentRequest = { text: { en: string; hi: string }; ref: string };

/** Everything that isn't a tab of its own opens from here. */
const SHORTCUTS: { id: Screen; icon: IconName; en: string; hi: string }[] = [
  { id: "switch", icon: "briefcase", en: "Changed job", hi: "नौकरी बदली" },
  { id: "leaving", icon: "exit", en: "Leaving", hi: "नौकरी छोड़ना" },
];

/** Home: take-home, one next step, the tax check, two shortcuts, and For you open below. */
export function Home({
  persona,
  summary,
  lang,
  go,
  sent = null,
  banner,
}: {
  /** Shown first when the payslip says the person joined this tax year. */
  banner?: ReactNode;
  persona: Persona;
  summary: PaydaySummary;
  lang: Lang;
  go: (s: Screen) => void;
  sent?: SentRequest | null;
}) {
  const t = pick(lang);
  const takeHomeRef = useCountUp(summary.takeHome, rupees);
  const step = summary.step;
  // When the next step is to save tax, it points at the benefits below and quotes their total, so Home shows one figure.
  const mostSaved = useMemo(() => {
    const f = forYou(persona);
    return f.hasTax ? Math.max(0, f.taxNow - f.taxAfter) : 0;
  }, [persona]);
  const below = step?.screen === "save" && summary.tds.status !== "wrongly-cut" && persona.regime !== "old" && mostSaved > 0;
  const pf = persona.deductions.filter((d) => d.key === "pf").reduce((s, d) => s + d.amount, 0);
  const parts = [
    { key: "take", label: t("Take-home", "हाथ में आए"), amount: summary.takeHome },
    { key: "pf", label: "PF", amount: pf },
    { key: "tax", label: t("Tax", "टैक्स"), amount: persona.tdsThisMonth },
    { key: "other", label: t("Other", "बाकी"), amount: summary.deductions - persona.tdsThisMonth - pf },
  ].filter((p) => p.amount > 0);
  const { expectedMonthly: due, actualMonthly: cut } = summary.tds;
  const top = Math.max(1, due, cut);
  // The tile is about the tax cut only: savings have their own card. On the old regime the right cut depends on proofs.
  const old = persona.regime === "old";
  const tone = old ? "amber" : summary.tds.status === "ok" ? "green" : summary.tds.status === "wrongly-cut" ? "red" : "amber";
  const verdict = old
    ? t("Old regime: Compare the two", "पुरानी व्यवस्था: दोनों की तुलना करें")
    : {
        ok: t("Tax cut looks right", "टैक्स कटौती सही लगती है"),
        "wrongly-cut": t("Tax cut that you don't owe", "टैक्स कटा, जो बनता नहीं"),
        "too-high": t("More tax cut than needed", "ज़रूरत से ज़्यादा टैक्स कटा"),
        "too-low": t("Less tax cut than needed", "ज़रूरत से कम टैक्स कटा"),
      }[summary.tds.status];

  return (
    <div className="stack">
      <h1 className="visually-hidden">{t("Home", "होम")}</h1>
      {banner}
      <div className="home-grid">
        <button type="button" className="hero hero-button" onClick={() => go("payslip")} aria-labelledby="takehome-label takehome-amount">
          <span id="takehome-label" className="eyebrow">
            {t(`Take-home, ${persona.month}`, `${persona.month} में हाथ में आए`)}
          </span>
          <span className="big-number" id="takehome-amount">
            <span ref={takeHomeRef}>{rupees(summary.takeHome)}</span>
          </span>
          <span className="hero-bar" aria-hidden="true">
            {parts.map((p) => (
              <i key={p.key} className={`hb-${p.key}`} style={{ flexGrow: p.amount }} />
            ))}
          </span>
          <span className="hero-legend">
            {parts.slice(1).map((p) => (
              <span key={p.key}>
                <i className={`hb-${p.key}`} aria-hidden="true" />
                {`${p.label} ${rupees(p.amount)}`}
              </span>
            ))}
          </span>
        </button>

        <section className="lime-card" aria-labelledby="next-step-title">
          <div className="lime-card-body">
            {sent ? (
              <>
                <p className="eyebrow">{t("Done for this month", "इस महीने का काम पूरा")}</p>
                <h2 id="next-step-title" className="step-title">
                  {sent.text[lang]}
                </h2>
                <p className="muted small">{t(`Request ${sent.ref}, sent to HR (mock).`, `अनुरोध ${sent.ref}, HR को भेजा गया (नमूना)।`)}</p>
              </>
            ) : step ? (
              <>
                <p className="eyebrow">{t("Your next step", "आपका अगला कदम")}</p>
                <h2 id="next-step-title" className="step-title">
                  {step.title[lang]}
                </h2>
                <p className="small">
                  {below
                    ? t(`The benefits below can cut your tax by ${rupees(mostSaved)} a year.`, `नीचे दिए फ़ायदे साल का टैक्स ${rupees(mostSaved)} घटा सकते हैं।`)
                    : step.body[lang]}
                </p>
              </>
            ) : null}
          </div>
          {(sent || step) && (
            <button type="button" className="lime-strip" onClick={() => go(sent ? "save" : below ? "foryou" : step!.screen)}>
              {sent ? t("See what changes", "देखें क्या बदलेगा") : t("Show me", "दिखाएँ")} <Icon name="next" />
            </button>
          )}
        </section>

        <button type="button" className={`card check-tile tone-${tone}`} onClick={() => go(old ? "regime" : "payslip")}>
          <span className="check-tile-head">
            <Icon name={tone === "green" ? "check" : "shield"} size={20} />
            <b>{verdict}</b>
            <Icon name="next" size={18} />
          </span>
          {!old && (
          <span className="mini-bars">
            <span>{t("Should be cut", "कटना चाहिए")}</span>
            <span className="mini-track">
              <i style={fill((due / top) * 100)} />
            </span>
            <b>{rupees(due)}</b>
            <span>{t("Was cut", "कटा")}</span>
            <span className="mini-track">
              <i className="was" style={fill((cut / top) * 100)} />
            </span>
            <b>{rupees(cut)}</b>
          </span>
          )}
        </button>

        <nav className="card shortcuts" aria-label={t("More", "और")}>
          {SHORTCUTS.map((q) => (
            <button key={q.id} type="button" onClick={() => go(q.id)}>
              <span className="tile">
                <Icon name={q.icon} size={22} />
              </span>
              <span>{q[lang]}</span>
            </button>
          ))}
        </nav>

        <ForYou key={persona.id} persona={persona} lang={lang} go={go} />
      </div>
    </div>
  );
}
