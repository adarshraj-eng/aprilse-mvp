"use client";
import { useMemo, type ReactNode } from "react";
import { chipsFor } from "@/lib/answers";
import type { BucketPlan, Spent } from "@/lib/buckets";
import { rupees } from "@/lib/format";
import type { PaydaySummary, Screen } from "@/lib/payday";
import type { Lang, Persona } from "@/lib/personas";
import type { YearSoFar } from "@/lib/year";
import { Icon, type IconName } from "./Icon";
import { BucketsCard, type SoFar } from "./Buckets";
import { YearCard } from "./Review";
import { useCountUp } from "./motion";
import { AskAbout, COLOUR_LABEL, Notice, Row, pick } from "./ui";

/** A change the employee approved, shown on Home so they always know where things stand. */
export type SentRequest = { text: { en: string; hi: string }; ref: string };

const QUICK: { id: Screen; icon: IconName; en: string; hi: string }[] = [
  { id: "payslip", icon: "payslip", en: "Payslip", hi: "स्लिप" },
  { id: "save", icon: "save", en: "Save tax", hi: "टैक्स बचाएँ" },
  { id: "plan", icon: "plan", en: "Plan a raise", hi: "बढ़ोतरी" },
  { id: "ask", icon: "ask", en: "Ask", hi: "पूछें" },
];

export function Home({
  persona,
  summary,
  lang,
  go,
  seenPayslip = false,
  sent = null,
  onChangeSlip,
  onAsk,
  year = null,
  buckets,
  spent = {},
  soFar = null,
  life,
  banner,
}: {
  /** "Changing jobs?": job switch this year, or leaving this job. */
  life?: ReactNode;
  /** Shown first when the payslip says the person joined this tax year. */
  banner?: ReactNode;
  persona: Persona;
  summary: PaydaySummary;
  lang: Lang;
  go: (s: Screen) => void;
  seenPayslip?: boolean;
  sent?: SentRequest | null;
  onChangeSlip?: () => void;
  onAsk?: (q: string, chipId?: string) => void;
  /** With several months uploaded: tax cut so far against tax due, and the take-home trend. */
  year?: YearSoFar | null;
  /** Allowance buckets made from this payslip, with this month's (demo) spends. */
  buckets?: BucketPlan;
  spent?: Spent;
  soFar?: SoFar;
}) {
  const t = pick(lang);
  const takeHomeRef = useCountUp(summary.takeHome, rupees);
  const firstChip = useMemo(() => chipsFor(persona)[0], [persona]);
  const step = summary.step;
  const saveDone = Boolean(sent);

  // The journey: read (done once the payslip is confirmed) → understand → save → done.
  const stages = [
    { en: "Read", hi: "पढ़ा", done: true },
    { en: "Understand", hi: "समझा", done: seenPayslip },
    { en: "Save", hi: "बचत", done: saveDone },
    { en: "Done", hi: "पूरा", done: seenPayslip && saveDone },
  ];
  const nowIndex = stages.findIndex((s) => !s.done);

  return (
    <div className="stack">
      <h1 className="visually-hidden">{t("Home", "होम")}</h1>
      {banner}
      <div className="home-grid">
        <section className="hero" aria-labelledby="takehome-label">
          <p id="takehome-label" className="eyebrow">
            {t(`Take-home, ${persona.month}`, `${persona.month} में हाथ में आए`)}
          </p>
          <p className="big-number">
            <span ref={takeHomeRef}>{rupees(summary.takeHome)}</span>
          </p>
          <p className="muted small">
            {t(
              `pay ${rupees(summary.gross)} · deductions ${rupees(summary.deductions)}`,
              `सैलरी ${rupees(summary.gross)} · कटौती ${rupees(summary.deductions)}`,
            )}
          </p>
          <div className="button-row" style={{ marginTop: 10 }}>
            <button type="button" className="secondary" onClick={() => go("payslip")}>
              {t("Payslip explained", "स्लिप समझें")}
            </button>
            {onChangeSlip && (
              <button type="button" className="ghost" onClick={onChangeSlip}>
                <Icon name="files" size={18} />
                {t("Payslips", "सभी स्लिप")}
              </button>
            )}
          </div>
        </section>

        <section className="lime-card" aria-labelledby="next-step-title">
          <div className="lime-card-body">
            <ol className="journey" aria-label={t("Your progress", "आपकी प्रगति")}>
              {stages.map((s, i) => (
                <li
                  key={s.en}
                  className={s.done ? "done" : i === nowIndex ? "now" : undefined}
                  aria-current={i === nowIndex ? "step" : undefined}
                >
                  {s[lang]}
                </li>
              ))}
            </ol>
            {sent ? (
              <>
                <p className="eyebrow">{t("Done for this month", "इस महीने का काम पूरा")}</p>
                <h2 id="next-step-title" className="step-title">
                  {sent.text[lang]}
                </h2>
                <p className="muted small">
                  {t(`Request ${sent.ref}, sent to HR (mock).`, `अनुरोध ${sent.ref}, HR को भेजा गया (नमूना)।`)}
                </p>
              </>
            ) : step ? (
              <>
                <p className="eyebrow">{t("Your next step", "आपका अगला कदम")}</p>
                <h2 id="next-step-title" className="step-title">
                  {step.title[lang]}
                </h2>
                <p className="small">{step.body[lang]}</p>
              </>
            ) : null}
          </div>
          {sent ? (
            <button type="button" className="lime-strip" onClick={() => go("save")}>
              {t("See what changes", "देखें क्या बदलेगा")} <Icon name="next" />
            </button>
          ) : step ? (
            <button type="button" className="lime-strip" onClick={() => go(step.screen)}>
              {t("Show me", "दिखाएँ")} <Icon name="next" />
            </button>
          ) : null}
        </section>

        <section className="card" aria-label={t("Tax check", "टैक्स जाँच")}>
          <Notice colour={summary.colour} title={COLOUR_LABEL[summary.colour][lang]}>
            {summary.message[lang]}
          </Notice>
          {year && <YearCard year={year} lang={lang} />}
          <button type="button" className="link-button" onClick={() => go("payslip")}>
            {t("See the working", "पूरा हिसाब देखें")}
          </button>
        </section>

        {buckets && (
          <BucketsCard
            plan={buckets}
            spent={spent}
            month={persona.month}
            soFar={soFar}
            lang={lang}
            onOpen={() => {
              go("save");
              const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
              setTimeout(() => document.getElementById("buckets")?.scrollIntoView({ behavior: calm ? "auto" : "smooth", block: "start" }), 80);
            }}
          />
        )}

        {year && year.trend.length > 1 && (
          <section className="card span-all" aria-labelledby="trend-title">
            <h2 id="trend-title" className="section-title">
              {t("Take-home, month by month", "हर महीने हाथ में")}
            </h2>
            <div className="trend" role="list">
              {year.trend.map((m) => {
                const top = Math.max(...year.trend.map((x) => x.takeHome));
                return (
                  <div className="trend-bar" role="listitem" key={m.month} aria-label={`${m.month}: ${rupees(m.takeHome)}`}>
                    <span className="trend-fill" style={{ height: `${Math.max(8, (m.takeHome / top) * 100)}%` }} data-on={m.month === persona.month} />
                    <span className="trend-label">{m.month.slice(0, 3)}</span>
                  </div>
                );
              })}
            </div>
          </section>
        )}

        <section className="card" aria-labelledby="quick-title">
          <h2 id="quick-title" className="section-title">
            {t("Quick checks", "जल्दी जाँचें")}
          </h2>
          <div className="quick">
            {QUICK.map((q) => (
              <button key={q.id} type="button" onClick={() => go(q.id)}>
                <span className="tile">
                  <Icon name={q.icon} size={22} />
                </span>
                {q[lang]}
              </button>
            ))}
          </div>
          {onAsk && firstChip && <AskAbout question={firstChip[lang]} chipId={firstChip.id} onAsk={onAsk} />}
        </section>
        {life}
        <section className="card span-all desktop-only" aria-labelledby="lines-title">
          <div className="row-main">
            <h2 id="lines-title" className="section-title">
              {t("Your payslip", "आपकी सैलरी स्लिप")}
            </h2>
            <button type="button" className="link-button" onClick={() => go("payslip")}>
              {t("Each line explained", "हर लाइन समझें")}
            </button>
          </div>
          <div className="lines">
            <div>
              {persona.earnings.map((e, i) => (
                <Row key={`${e.key}-${i}`} label={lang === "hi" ? e.labelHi : e.label} amount={e.amount} />
              ))}
            </div>
            <div>
              {persona.deductions.map((d, i) => (
                <Row key={`${d.key}-${i}`} label={lang === "hi" ? d.labelHi : d.label} amount={d.amount} sign="-" />
              ))}
              <Row label={t("Income tax (TDS)", "आयकर (TDS)")} amount={persona.tdsThisMonth} sign="-" />
              <Row label={t("Expected tax a month", "हर महीने अनुमानित टैक्स")} amount={summary.tds.expectedMonthly} />
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
