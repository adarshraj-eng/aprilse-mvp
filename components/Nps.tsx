"use client";
import { useState } from "react";
import { hrRequestText } from "@/lib/explain";
import { lakhs, rupees } from "@/lib/format";
import { annualBasicAt, monthlyPay } from "@/lib/payday";
import type { Lang, Persona } from "@/lib/personas";
import { perksFor } from "@/lib/smartperks";
import { npsCheck, salaryTax } from "@/lib/tax";
import type { SentRequest } from "./Home";
import { fill } from "./motion";
import { Icon } from "./Icon";
import { Notice, Row, Working, pick } from "./ui";

export type NpsStage = "compare" | "review" | "sent" | "payslip";
type Choice = "perks" | "npsMin" | "npsMax";

/**
 * Salary structure check: two ways to cut tax without changing total pay.
 * SmartPerks (SalarySe's own flexi benefits) comes first; employer NPS second, where the employer offers it.
 */
export function Nps({
  persona,
  lang,
  salary,
  initialStage = "compare",
  initialChoice,
  onSent,
}: {
  persona: Persona;
  lang: Lang;
  salary: number;
  /** For tests: start at a later step of the approve flow. */
  initialStage?: NpsStage;
  initialChoice?: Choice;
  /** Tells Home that a change was approved and sent to HR. */
  onSent?: (r: SentRequest) => void;
}) {
  const t = pick(lang);
  const hi = lang === "hi";
  const basic = annualBasicAt(persona, salary);
  const nps = npsCheck({ existingEmployerNps: (persona.slip.employerNps ?? 0) * 12, grossSalary: salary, annualBasic: basic, employerPf: Math.round(basic * 0.12) });
  const perks = perksFor(persona, salary);
  const [choice, setChoice] = useState<Choice>(initialChoice ?? (perks ? "perks" : nps.zeroTax ? "npsMin" : "npsMax"));
  const employerNpsNow = persona.slip.employerNps ?? 0;
  const [stage, setStage] = useState<NpsStage>(initialStage);

  const npsOpt = choice === "npsMin" && nps.zeroTax ? nps.zeroTax : nps.max;
  const isPerks = choice === "perks" && perks !== null;
  const amount = isPerks ? perks.amount : npsOpt.employerNps;
  const monthly = Math.round(amount / 12);
  const taxSaved = isPerks ? perks.taxSaved : npsOpt.taxSaved;
  const now = monthlyPay(persona, salary);
  const next = isPerks ? monthlyPay(persona, salary, 0, amount) : monthlyPay(persona, salary, amount);
  const cash = next.takeHome - now.takeHome;
  const isRaise = persona.raise !== undefined && salary === persona.raise.newAnnualGross;
  const fromEn = isRaise ? persona.raise!.from : "next month";
  const from = fromEn === "next month" ? t("next month", "अगले महीने") : fromEn;
  const where = isPerks ? "SmartPerks" : "NPS";

  const header = (
    <div>
      <h2 className="section-title">{t("SmartPerks or NPS", "SmartPerks या NPS")}</h2>
      <p className="muted small">
        {t(`SmartPerks or employer NPS, on ${lakhs(salary)} a year`, `${lakhs(salary)} सालाना पर SmartPerks या कंपनी का NPS`)}
      </p>
    </div>
  );
  const rulesNote = isRaise && (
    <p className="muted small">
      {t(
        "Worked out on 2026-27 rules; Budget 2027 could change them.",
        "2026-27 के नियमों से निकाला गया; बजट 2027 इन्हें बदल सकता है।",
      )}
    </p>
  );

  if (nps.withoutNps.total === 0 || taxSaved <= 0) {
    return (
      <div className="stack">
        {header}
        <Notice colour="green" title={t("No change needed", "कोई बदलाव ज़रूरी नहीं")}>
          {t(
            "You pay ₹0 tax at this salary, so moving pay into SmartPerks or NPS won't save tax. SmartPerks can still make everyday spends easier, and NPS is an option for retirement savings.",
            "इस सैलरी पर आपका टैक्स ₹0 है, इसलिए SmartPerks या NPS से टैक्स नहीं बचेगा। SmartPerks रोज़ के खर्च आसान बना सकता है, और NPS रिटायरमेंट की बचत का विकल्प है।",
          )}
        </Notice>
      </div>
    );
  }

  if (stage === "payslip") {
    const tax = isPerks
      ? salaryTax({ grossSalary: salary, exemptReimbursements: amount })
      : salaryTax({ grossSalary: salary, employerNps: amount });
    return (
      <div className="stack">
        <div>
          <h2 className="section-title">{t(`Payslip, ${from}`, `सैलरी स्लिप, ${from}`)}</h2>
          <p className="muted small">{t("Mock: After HR makes the change", "नमूना: HR के बदलाव के बाद")}</p>
        </div>
        <section className="card">
          <p className="eyebrow">{t("Earnings", "कमाई")}</p>
          {next.earnings.map((e, i) => (
            <Row key={`${e.key}-${i}`} label={hi ? e.labelHi : e.label} amount={e.amount} />
          ))}
          <Row label={t("Total pay in cash", "नकद कुल सैलरी")} amount={next.cashGross} strong />
          <p className="eyebrow spaced">{t("Deductions", "कटौती")}</p>
          {next.deductions.map((d, i) => (
            <Row key={`${d.key}-${i}`} label={hi ? d.labelHi : d.label} amount={d.amount} sign="-" />
          ))}
          <Row label={t("Income tax (TDS)", "आयकर (TDS)")} amount={next.tds} sign="-" />
          <Row label={t("Take-home", "हाथ में आए")} amount={next.takeHome} strong />
          <p className="eyebrow spaced">{isPerks ? t("Benefits", "बेनिफ़िट") : t("Paid into your accounts", "आपके खातों में जमा")}</p>
          {isPerks ? (
            <Row
              label={t("SmartPerks allowance", "SmartPerks भत्ता")}
              amount={next.perksMonthly}
              note={t(
                "New this month. Spent by UPI on meals, fuel and phone; not taxed.",
                "इस महीने से नया। खाने, ईंधन और फ़ोन पर UPI से खर्च होता है; टैक्स नहीं।",
              )}
            />
          ) : (
            <Row
              label={t("Employer NPS", "कंपनी का NPS योगदान")}
              amount={next.npsMonthly}
              note={t("New this month. Not taxed, up to 14% of basic.", "इस महीने से नया। मूल वेतन के 14% तक टैक्स नहीं।")}
            />
          )}
        </section>
        <Notice colour="green" title={t("Tax check: All good", "टैक्स जाँच: सब ठीक")}>
          {isPerks
            ? t(
                `Tax for the year is now ${rupees(tax.total)}, and ${rupees(amount)} a year comes to you as SmartPerks.`,
                `अब साल का टैक्स ${rupees(tax.total)} है, और साल के ${rupees(amount)} आपको SmartPerks के रूप में मिलेंगे।`,
              )
            : t(
                `Tax for the year is now ${rupees(tax.total)}, and ${rupees(amount)} a year builds up in your NPS.`,
                `अब साल का टैक्स ${rupees(tax.total)} है, और साल में ${rupees(amount)} आपके NPS में जमा होंगे।`,
              )}
        </Notice>
        <Working lines={tax.working} lang={lang} />
        {rulesNote}
      </div>
    );
  }

  if (stage === "sent") {
    const steps = [
      { done: true, icon: "check" as const, title: t("You approved", "आपने मंज़ूर किया"), body: t(`${where} ${rupees(monthly)} a month`, `${where} हर महीने ${rupees(monthly)}`) },
      { done: true, icon: "send" as const, title: t("Sent to HR", "HR को भेजा"), body: t("Request APR-1042", "अनुरोध APR-1042") },
      { done: false, icon: "files" as const, title: t("HR updates payroll", "HR पेरोल बदलता है"), body: t("Usually 2–3 working days (mock)", "आम तौर पर 2–3 दिन (नमूना)") },
      { done: false, icon: "payslip" as const, title: t(`Payslip from ${from}`, `${from} की स्लिप`), body: t(`Tax ${rupees(nps.withoutNps.total)} → ${rupees(nps.withoutNps.total - taxSaved)} a year`, `टैक्स ${rupees(nps.withoutNps.total)} → ${rupees(nps.withoutNps.total - taxSaved)} सालाना`) },
    ];
    return (
      <div className="stack">
        {header}
        <div className="ticket">
          <div>
            <p className="eyebrow">{t("Request to HR · mock", "HR को अनुरोध · नमूना")}</p>
            <p className="ticket-ref">APR-1042</p>
          </div>
          <div className="ticket-save">
            <span className="muted small">{t("Tax saved a year", "साल में टैक्स बचत")}</span>
            <b className="lime">{rupees(taxSaved)}</b>
          </div>
        </div>
        <ol className="stepper">
          {steps.map((st, i) => (
            <li key={i} className={st.done ? "done" : i === 2 ? "current" : undefined}>
              <span className="stepper-dot" aria-hidden="true">
                <Icon name={st.icon} size={16} />
              </span>
              <div>
                <p className="stepper-title">{st.title}</p>
                <p className="muted small">{st.body}</p>
              </div>
            </li>
          ))}
        </ol>
        <button type="button" className="primary wide" onClick={() => setStage("payslip")}>
          <Icon name="payslip" size={18} />
          {t(`See your ${from} payslip`, `${from} की सैलरी स्लिप देखें`)}
          <Icon name="next" />
        </button>
      </div>
    );
  }

  if (stage === "review") {
    return (
      <div className="stack">
        {header}
        <section className="card">
          <p className="eyebrow">{t("Your request to HR", "HR को आपका अनुरोध")}</p>
          <blockquote className="quote" translate="no" lang="en">
            {hrRequestText(persona, monthly, salary, fromEn, isPerks ? "perks" : "nps")}
          </blockquote>
          <p className="muted small">
            {t("Mock: nothing is sent to a real HR team in this demo.", "नमूना: इस डेमो में किसी असली HR टीम को कुछ नहीं भेजा जाता।")}
          </p>
          <div className="button-row">
            <button
              type="button"
              className="primary"
              onClick={() => {
                setStage("sent");
                onSent?.({
                  text: {
                    en: `${where} ${rupees(monthly)} a month from ${fromEn}: tax ${rupees(nps.withoutNps.total)} → ${rupees(nps.withoutNps.total - taxSaved)}`,
                    hi: `${from} से हर महीने ${rupees(monthly)} ${where} में: टैक्स ${rupees(nps.withoutNps.total)} → ${rupees(nps.withoutNps.total - taxSaved)}`,
                  },
                  ref: "APR-1042",
                });
              }}
            >
              {t("Send to HR", "HR को भेजें")}
            </button>
            <button type="button" className="secondary" onClick={() => setStage("compare")}>
              {t("Cancel", "रद्द करें")}
            </button>
          </div>
        </section>
      </div>
    );
  }

  const cashText =
    cash === 0
      ? t("Cash in hand stays the same.", "हाथ में आने वाला पैसा उतना ही रहता है।")
      : cash < 0
        ? t(`Cash in hand falls by ${rupees(-cash)} a month.`, `हाथ में हर महीने ${rupees(-cash)} कम नकद आएँगे।`)
        : t(`Cash in hand rises by ${rupees(cash)} a month.`, `हाथ में हर महीने ${rupees(cash)} ज़्यादा नकद आएँगे।`);

  return (
    <div className="stack">
      {header}

      <Notice colour="amber" title={t(`Tax this year: ${rupees(nps.withoutNps.total)}`, `इस साल का टैक्स: ${rupees(nps.withoutNps.total)}`)}>
        {!perks
          ? t(
              "Employer NPS can cut it without changing your total pay, if your employer offers it.",
              "कुल सैलरी बदले बिना कंपनी का NPS इसे घटा सकता है, अगर आपकी कंपनी देती है।",
            )
          : t(
          "Two ways to cut it without changing your total pay: SalarySe's SmartPerks, or employer NPS if your employer offers it.",
          "कुल सैलरी बदले बिना इसे घटाने के दो तरीके: SalarySe का SmartPerks, या कंपनी का NPS अगर आपकी कंपनी देती है।",
        )}
      </Notice>

      <fieldset className="card options">
        <legend className="eyebrow">{t("Pick one", "एक चुनें")}</legend>
        {perks && (
          <label className={`option${choice === "perks" ? " option-on" : ""}`}>
            <input type="radio" name="structure" checked={choice === "perks"} onChange={() => setChoice("perks")} />
            <span>
              <b>{t("SmartPerks: Meals, fuel, phone", "SmartPerks: खाना, ईंधन, फ़ोन")}</b>
              <br />
              {t(`${rupees(perks.amount)} a year · no lock-in`, `साल का ${rupees(perks.amount)} · कोई लॉक-इन नहीं`)}
            </span>
            <span className="option-save">{t(`Saves ${rupees(perks.taxSaved)}/yr`, `${rupees(perks.taxSaved)}/साल बचत`)}</span>
          </label>
        )}
        {nps.zeroTax && (
          <label className={`option${choice === "npsMin" ? " option-on" : ""}`}>
            <input type="radio" name="structure" checked={choice === "npsMin"} onChange={() => setChoice("npsMin")} />
            <span>
              <b>{t("Employer NPS, smallest for ₹0 tax", "कंपनी NPS, ₹0 टैक्स के लिए सबसे कम")}</b>
              <br />
              {t(`${rupees(nps.zeroTax.employerNps)} a year · retirement, till 60`, `साल का ${rupees(nps.zeroTax.employerNps)} · रिटायरमेंट, 60 तक`)}
            </span>
            <span className="option-save">{t(`Saves ${rupees(nps.zeroTax.taxSaved)}/yr`, `${rupees(nps.zeroTax.taxSaved)}/साल बचत`)}</span>
          </label>
        )}
        {nps.max.employerNps > 0 || !employerNpsNow ? (
          <label className={`option${choice === "npsMax" ? " option-on" : ""}`}>
            <input type="radio" name="structure" checked={choice === "npsMax"} onChange={() => setChoice("npsMax")} />
            <span>
              <b>{t("Employer NPS, most allowed (14% of basic)", "कंपनी NPS, सबसे ज़्यादा (मूल वेतन का 14%)")}</b>
              <br />
              {t(`${rupees(nps.max.employerNps)} a year · retirement, till 60`, `साल का ${rupees(nps.max.employerNps)} · रिटायरमेंट, 60 तक`)}
            </span>
            <span className="option-save">{t(`Saves ${rupees(nps.max.taxSaved)}/yr`, `${rupees(nps.max.taxSaved)}/साल बचत`)}</span>
          </label>
        ) : (
          <p className="muted small">
            {t(
              `Employer NPS: your employer already puts ${rupees(employerNpsNow)} a month into NPS, the most allowed, so there's no more room there.`,
              `कंपनी NPS: आपकी कंपनी पहले से हर महीने ${rupees(employerNpsNow)} NPS में डालती है, जो सबसे ज़्यादा सीमा है, इसलिए वहाँ और जगह नहीं है।`,
            )}
          </p>
        )}
      </fieldset>

      <section className="card">
        <div className="duo-bars" role="table" aria-label={t(`Now compared with ${where}`, `अभी और ${where} के साथ`)}>
          {(
            [
              [t("Cash in hand each month", "हर महीने नकद हाथ में"), now.takeHome, next.takeHome, "cash"],
              [t(`Into ${where} each month`, `हर महीने ${where} में`), 0, monthly, "perk"],
              [t("Tax for the year", "साल का टैक्स"), now.annualTax, next.annualTax, "tax"],
              [t(`Yours for the year (cash + ${where})`, `साल में आपका (नकद + ${where})`), now.takeHome * 12, next.takeHome * 12 + amount, "yours"],
            ] as [string, number, number, string][]
          ).map(([label, a, b, kind]) => {
            const top = Math.max(1, a, b);
            return (
              <div className="duo" role="row" key={kind}>
                <p className="duo-label" role="rowheader">
                  {label}
                </p>
                <div className="duo-line" role="cell">
                  <span className="duo-tag">{t("Now", "अभी")}</span>
                  <span className="duo-track">
                    <i className="was" style={fill((a / top) * 100)} />
                  </span>
                  <b>{rupees(a)}</b>
                </div>
                <div className="duo-line" role="cell">
                  <span className="duo-tag">{t("With", "साथ")}</span>
                  <span className="duo-track">
                    <i className={kind === "tax" ? "less" : "more"} style={fill((b / top) * 100)} />
                  </span>
                  <b className="lime">{rupees(b)}</b>
                </div>
              </div>
            );
          })}
        </div>
        <p className="small strong">{cashText}</p>
        <details className="more">
          <summary>{t("How it works", "यह कैसे काम करता है")}</summary>
        <p className="small">
          {isPerks
            ? t(
                `Your employer moves ${rupees(monthly)} a month of special allowance into SmartPerks. You spend it on meals, fuel and your phone by UPI in the SalarySe app, and it isn't taxed. Tax falls by ${rupees(taxSaved)} a year.`,
                `कंपनी हर महीने ${rupees(monthly)} विशेष भत्ते से SmartPerks में डालती है। आप इसे SalarySe ऐप में UPI से खाने, ईंधन और फ़ोन पर खर्च करते हैं, और इस पर टैक्स नहीं लगता। साल का टैक्स ${rupees(taxSaved)} घटता है।`,
              )
            : t(
                `Your employer moves ${rupees(monthly)} a month from your special allowance into NPS, so your total pay stays ${lakhs(salary)}. Tax falls by ${rupees(taxSaved)} a year.`,
                `कंपनी हर महीने ${rupees(monthly)} विशेष भत्ते से NPS में डालती है, इसलिए कुल सैलरी ${lakhs(salary)} ही रहती है। साल का टैक्स ${rupees(taxSaved)} घटता है।`,
              )}
        </p>
        <p className="muted small">
          {isPerks
            ? t(
                "Tax-free only for real spending your employer's SmartPerks plan covers; a CA can confirm. No lock-in: you use it every month.",
                "टैक्स-फ़्री सिर्फ़ उन असली खर्चों पर जो कंपनी का SmartPerks प्लान कवर करता है; CA पुष्टि कर सकता है। कोई लॉक-इन नहीं: हर महीने इस्तेमाल करें।",
              )
            : t(
                "NPS is for retirement: most of it stays invested until you are 60. Your employer has to offer it. AprilSe names product types only, never specific funds.",
                "NPS रिटायरमेंट के लिए है: ज़्यादातर पैसा 60 साल की उम्र तक निवेश रहता है। कंपनी का इसे देना ज़रूरी है। AprilSe सिर्फ़ प्रोडक्ट का प्रकार बताता है, कोई खास फ़ंड नहीं।",
              )}
        </p>
        </details>
        {rulesNote}
      </section>

      <button type="button" className="primary wide" onClick={() => setStage("review")}>
        <Icon name="send" size={18} />
        {t("Approve and send to HR", "मंज़ूर करें और HR को भेजें")}
      </button>
    </div>
  );
}
