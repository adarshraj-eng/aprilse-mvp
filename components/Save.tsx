"use client";
import { hrTdsText } from "@/lib/explain";
import type { BucketPlan, Spent } from "@/lib/buckets";
import { lakhs, rupees } from "@/lib/format";
import { foundBuckets } from "@/lib/found";
import { annualBills, type PaydaySummary, type Screen } from "@/lib/payday";
import type { Lang, Persona } from "@/lib/personas";
import { salaryTax } from "@/lib/tax";
import type { SentRequest } from "./Home";
import { Buckets, type SoFar } from "./Buckets";
import { Icon } from "./Icon";
import { Nps } from "./Nps";
import { Perks } from "./Perks";
import { AskAbout, Notice, pick } from "./ui";

/**
 * Save tax: every way to save for this payslip on one screen, in the order that matters.
 * 1. Fix tax that is cut by mistake. 2. Move fuel and phone allowances to SmartPerks.
 * 3. SmartPerks or employer NPS for the rest. Approving sends a mock request to HR.
 */
export function Save({
  persona,
  summary,
  lang,
  salary,
  setSalary,
  sent,
  onSent,
  go,
  onAsk,
  buckets,
  spent = {},
  soFar = null,
  onSpent = () => {},
}: {
  persona: Persona;
  summary: PaydaySummary;
  lang: Lang;
  salary: number;
  setSalary: (n: number) => void;
  sent: SentRequest | null;
  onSent: (r: SentRequest) => void;
  go: (s: Screen) => void;
  onAsk: (q: string, chipId?: string) => void;
  buckets?: BucketPlan;
  spent?: Spent;
  soFar?: SoFar;
  onSpent?: (s: Spent) => void;
}) {
  const t = pick(lang);
  const today = persona.annualGross;
  const raise = persona.raise;
  const isToday = salary === today;
  const allowances = annualBills(persona);
  const found = foundBuckets(persona);
  const tax = salaryTax({ grossSalary: salary }).total;
  const wrongTds = isToday && summary.tds.status === "wrongly-cut";
  const cut = summary.tds.actualMonthly;

  const choices = [
    { value: today, en: `Today`, hi: `अभी` },
    ...(raise
      ? [
          {
            value: raise.newAnnualGross,
            en: `After raise`,
            hi: `बढ़ोतरी के बाद`,
          },
        ]
      : []),
    ...(salary !== today && salary !== raise?.newAnnualGross
      ? [{ value: salary, en: `Your plan`, hi: `आपका प्लान` }]
      : []),
  ];

  return (
    <div className="stack">
      <div>
        <h1 className="greeting">{t("Cut tax", "टैक्स घटाएँ")}</h1>
        <p className="muted small">
          {t(`Ways to save on ${lakhs(salary)} a year, best first.`, `${lakhs(salary)} सालाना पर बचत के तरीके, सबसे अच्छा पहले।`)}
        </p>
      </div>

      {choices.length > 1 && (
        <div className="salary-tiles" role="group" aria-label={t("Which salary", "कौन सी सैलरी")}>
          {choices.map((c) => {
            const tx = salaryTax({ grossSalary: c.value }).total;
            return (
              <button key={c.value} type="button" className="salary-tile" aria-pressed={salary === c.value} onClick={() => setSalary(c.value)}>
                <span className="salary-tile-name">{c[lang]}</span>
                <span className="salary-tile-amount">{lakhs(c.value)}</span>
                <span className={`salary-tile-tax${tx ? "" : " zero"}`}>
                  {t(`Tax ${rupees(tx)}/yr`, `टैक्स ${rupees(tx)}/साल`)}
                </span>
              </button>
            );
          })}
        </div>
      )}

      {wrongTds && (
        <section className="card" aria-labelledby="fix-title">
          <h2 id="fix-title" className="section-title">
            {t("Fix this first", "पहले यह ठीक करें")}
          </h2>
          <Notice colour="red" title={t(`${rupees(cut)} cut that you don't owe`, `${rupees(cut)} कटे, जो बनते ही नहीं`)}>
            {summary.message[lang]}
          </Notice>
          <p className="eyebrow spaced">{t("Your note to HR", "HR को आपका नोट")}</p>
          {/* The note goes to HR, so it stays in English in every language. */}
          <blockquote className="quote" translate="no" lang="en">
            {hrTdsText(persona, cut)}
          </blockquote>
          <p className="muted small">
            {t(
              "What's already cut comes back when you file your return after the year ends (usually by 31 July).",
              "जो कट चुका है, वह साल खत्म होने के बाद रिटर्न भरने पर वापस मिलता है (आम तौर पर 31 जुलाई तक)।",
            )}
          </p>
          <button
            type="button"
            className="primary"
            disabled={Boolean(sent)}
            onClick={() =>
              onSent({
                text: {
                  en: `Asked HR to stop the ${rupees(cut)} monthly tax cut`,
                  hi: `HR से हर महीने ${rupees(cut)} की टैक्स कटौती रोकने को कहा`,
                },
                ref: "APR-1044",
              })
            }
          >
            {sent ? t("Sent to HR (mock)", "HR को भेजा गया (नमूना)") : t("Send to HR (mock)", "HR को भेजें (नमूना)")}
          </button>
        </section>
      )}

      {/* On the old regime, which regime to be on is the first question. */}
      {persona.regime === "old" && (
        <button type="button" className="life-banner" onClick={() => go("regime")}>
          <span className="life-banner-icon" aria-hidden="true">
            <Icon name="swap" size={22} />
          </span>
          <span>
            <b>{t("You're on the old regime", "आप पुरानी व्यवस्था में हैं")}</b>
            <span className="small">{t("Check which one costs you less first.", "पहले देखें किसमें कम टैक्स है।")}</span>
          </span>
          <Icon name="next" />
        </button>
      )}

      {allowances > 0 && isToday && tax > 0 ? (
        <>
          <section className="card" id="structure">
            <Perks persona={persona} lang={lang} onSent={onSent} />
          </section>
          <details className="more">
            <summary>{t("Other ways: SmartPerks or NPS", "दूसरे तरीके: SmartPerks या NPS")}</summary>
            <section className="card">
              <Nps persona={persona} lang={lang} salary={salary} onSent={onSent} />
            </section>
          </details>
        </>
      ) : (
        <section className="card" id="structure">
          <Nps key={salary} persona={persona} lang={lang} salary={salary} onSent={onSent} />
        </section>
      )}

      {buckets && (buckets.kind !== "none" || found.length > 0) && (
        <details className="more">
          <summary>
            <span id="buckets">{t("Allowance buckets", "भत्ता बकेट")}</span>
          </summary>
          <Buckets plan={buckets} spent={spent} month={persona.month} soFar={soFar} found={found} oldRegime={persona.regime === "old"} lang={lang} onSpent={onSpent} />
        </details>
      )}

      {wrongTds ? (
        <AskAbout
          question={t(`Why was ${rupees(cut)} tax cut when I owe none?`, `टैक्स नहीं बनता, फिर ${rupees(cut)} क्यों कटे?`)}
          chipId="wrong-tds"
          onAsk={onAsk}
        />
      ) : (
        <AskAbout
          question={t("SmartPerks or NPS: Which suits me?", "SmartPerks या NPS: मेरे लिए क्या ठीक है?")}
          chipId="perks-or-nps"
          onAsk={onAsk}
        />
      )}

      {sent && (
        <button type="button" className="primary wide" onClick={() => go("home")}>
          {t("Done: Back to home", "पूरा: होम पर जाएँ")}
          <Icon name="next" />
        </button>
      )}
    </div>
  );
}
