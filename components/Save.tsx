"use client";
import { hrTdsText } from "@/lib/explain";
import type { BucketPlan, Spent } from "@/lib/buckets";
import { lakhs, rupees } from "@/lib/format";
import { annualBills, type PaydaySummary, type Screen } from "@/lib/payday";
import type { Lang, Persona } from "@/lib/personas";
import { salaryTax } from "@/lib/tax";
import type { SentRequest } from "./Home";
import { Buckets, type SoFar } from "./Buckets";
import { Icon } from "./Icon";
import { Nps } from "./Nps";
import { Perks } from "./Perks";
import { Regime } from "./Regime";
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
  const tax = salaryTax({ grossSalary: salary }).total;
  const wrongTds = isToday && summary.tds.status === "wrongly-cut";
  const cut = summary.tds.actualMonthly;

  const choices = [
    { value: today, en: `today · ${lakhs(today)}`, hi: `अभी · ${lakhs(today)}` },
    ...(raise
      ? [
          {
            value: raise.newAnnualGross,
            en: `after raise · ${lakhs(raise.newAnnualGross)}`,
            hi: `बढ़ोतरी के बाद · ${lakhs(raise.newAnnualGross)}`,
          },
        ]
      : []),
    ...(salary !== today && salary !== raise?.newAnnualGross
      ? [{ value: salary, en: `your plan · ${lakhs(salary)}`, hi: `आपका प्लान · ${lakhs(salary)}` }]
      : []),
  ];

  return (
    <div className="stack">
      <div>
        <h1 className="greeting">{t("save tax", "टैक्स बचाएँ")}</h1>
        <p className="muted small">
          {t(`Ways to save on ${lakhs(salary)} a year, best first.`, `${lakhs(salary)} सालाना पर बचत के तरीके, सबसे अच्छा पहले।`)}
        </p>
      </div>

      {choices.length > 1 && (
        <div className="segmented" role="group" aria-label={t("Which salary", "कौन सी सैलरी")}>
          {choices.map((c) => (
            <button key={c.value} type="button" aria-pressed={salary === c.value} onClick={() => setSalary(c.value)}>
              {c[lang]}
            </button>
          ))}
        </div>
      )}

      {wrongTds && (
        <section className="card" aria-labelledby="fix-title">
          <h2 id="fix-title" className="section-title">
            {t("1 · fix this first", "1 · पहले यह ठीक करें")}
          </h2>
          <Notice colour="red" title={t(`${rupees(cut)} cut that you don't owe`, `${rupees(cut)} कटे, जो बनते ही नहीं`)}>
            {summary.message[lang]}
          </Notice>
          <p className="eyebrow spaced">{t("Your note to HR", "HR को आपका नोट")}</p>
          <blockquote className="quote">{hrTdsText(persona, cut)}</blockquote>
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
      {persona.regime === "old" && <Regime persona={persona} lang={lang} />}

      {allowances > 0 && isToday && tax > 0 ? (
        <>
          <section className="card">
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
        <section className="card">
          <Nps key={salary} persona={persona} lang={lang} salary={salary} onSent={onSent} />
        </section>
      )}

      {persona.regime !== "old" && <Regime persona={persona} lang={lang} />}

      {buckets && (
        <Buckets plan={buckets} spent={spent} month={persona.month} soFar={soFar} oldRegime={persona.regime === "old"} lang={lang} onSpent={onSpent} />
      )}

      {wrongTds ? (
        <AskAbout
          question={t(`Why was ${rupees(cut)} tax cut when I owe none?`, `टैक्स नहीं बनता, फिर ${rupees(cut)} क्यों कटे?`)}
          chipId="wrong-tds"
          onAsk={onAsk}
        />
      ) : (
        <AskAbout
          question={t("SmartPerks or NPS: which suits me?", "SmartPerks या NPS: मेरे लिए क्या ठीक है?")}
          chipId="perks-or-nps"
          onAsk={onAsk}
        />
      )}

      {sent && (
        <button type="button" className="primary wide" onClick={() => go("home")}>
          {t("done: back to home", "पूरा: होम पर जाएँ")}
          <Icon name="next" />
        </button>
      )}
    </div>
  );
}
