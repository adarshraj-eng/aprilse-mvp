"use client";
import { lakhs, rupees } from "@/lib/format";
import type { PayslipRead } from "@/lib/payslip";
import type { Lang, Persona } from "@/lib/personas";
import type { YearSoFar } from "@/lib/year";
import { Notice, Row, pick } from "./ui";

const YEAR_STATUS: Record<YearSoFar["status"], { colour: "green" | "amber" | "red"; en: string; hi: string }> = {
  ok: { colour: "green", en: "on track", hi: "सही चल रहा है" },
  "too-low": { colour: "amber", en: "too little tax cut", hi: "कम टैक्स कटा" },
  "too-high": { colour: "amber", en: "more tax cut than needed", hi: "ज़रूरत से ज़्यादा टैक्स कटा" },
  "wrongly-cut": { colour: "red", en: "tax cut that isn't owed", hi: "टैक्स कटा जो बनता नहीं" },
};

/** Year so far, shared by the check screen and Home. */
export function YearCard({ year, lang }: { year: YearSoFar; lang: Lang }) {
  const t = pick(lang);
  const s = YEAR_STATUS[year.status];
  return (
    <Notice
      colour={s.colour}
      title={t(`Year so far (${year.taxYear}): ${s.en}`, `साल अब तक (${year.taxYear}): ${s.hi}`)}
    >
      {t(
        `${rupees(year.tdsCut)} of tax cut in the ${year.months} months uploaded (${year.from} to ${year.to}); ${rupees(year.taxDue)} was due for those months.`,
        `अपलोड किए ${year.months} महीनों (${year.from} से ${year.to}) में ${rupees(year.tdsCut)} टैक्स कटा; उन महीनों का ${rupees(year.taxDue)} बनता था।`,
      )}
    </Notice>
  );
}

/** Shows what was read, so the employee can check it before anything else. */
export function Review({
  persona,
  slips = [persona.slip],
  notes = [],
  year = null,
  lang,
  onConfirm,
  onRetry,
}: {
  persona: Persona;
  slips?: PayslipRead[];
  notes?: string[];
  year?: YearSoFar | null;
  lang: Lang;
  onConfirm: () => void;
  onRetry: () => void;
}) {
  const t = pick(lang);
  const hi = lang === "hi";
  const slip = persona.slip;
  const many = slips.length > 1;
  const who = [slip.name, slip.designation, slip.location, many ? null : slip.month].filter(Boolean).join(" · ");
  const byAi = slips.some((s) => s.source === "ai");

  return (
    <div className="stack">
      <div>
        <h1 className="greeting">
          {many ? t(`we found ${slips.length} payslips`, `${slips.length} सैलरी स्लिप मिलीं`) : t("here's what we read", "हमने यह पढ़ा")}
        </h1>
        {who && <p className="muted small">{who}</p>}
      </div>

      {many && (
        <section className="card" aria-label={t("Months found", "मिले महीने")}>
          <div className="compare-row compare-head">
            <span>{t("Month", "महीना")}</span>
            <span>{t("Take-home", "हाथ में")}</span>
            <span>{t("Tax cut", "टैक्स कटा")}</span>
          </div>
          {slips.map((s, i) => (
            <div className="compare-row" key={`${s.month}-${i}`}>
              <span>
                {s.month ?? t("Month not shown", "महीना नहीं लिखा")}
                {i === 0 && <span className="tag">{t("latest", "नया")}</span>}
                {s.source === "ai" && <span className="tag tag-ai">AI</span>}
              </span>
              <span className="amount">{rupees(s.net)}</span>
              <span className="amount">{rupees(s.tds)}</span>
            </div>
          ))}
        </section>
      )}

      {year && <YearCard year={year} lang={lang} />}

      <section className="card">
        {many && <p className="section-title">{t(`${slip.month ?? "Latest"}, line by line`, `${slip.month ?? "नया"}, हर लाइन`)}</p>}
        <p className="eyebrow">{t("Earnings, this month", "कमाई, इस महीने")}</p>
        {persona.earnings.map((e, i) => (
          <Row key={`${e.key}-${i}`} label={hi ? e.labelHi : e.label} amount={e.amount} />
        ))}
        <p className="eyebrow spaced">{t("Deductions", "कटौती")}</p>
        {persona.deductions.map((d, i) => (
          <Row key={`${d.key}-${i}`} label={hi ? d.labelHi : d.label} amount={d.amount} sign="-" />
        ))}
        <Row label={t("Income tax (TDS)", "आयकर (TDS)")} amount={persona.tdsThisMonth} sign="-" />
        <Row label={t("Take-home", "हाथ में आए")} amount={slip.net} strong />
      </section>

      <p className="muted small">
        {slip.annualGrossPrinted
          ? t(`Annual salary ${lakhs(persona.annualGross)}, from the slip.`, `सालाना सैलरी ${lakhs(persona.annualGross)}, स्लिप से।`)
          : persona.oneOff
            ? t(
                `Annual salary ${lakhs(persona.annualGross)}, worked out as 12 × regular monthly pay, with this month's one-off pay counted once.`,
                `सालाना सैलरी ${lakhs(persona.annualGross)}, नियमित मासिक सैलरी × 12 से, और इस महीने की एक बार की रकम एक ही बार गिनी गई।`,
              )
            : t(
                `Annual salary ${lakhs(persona.annualGross)}, worked out as 12 × this month's pay.`,
                `सालाना सैलरी ${lakhs(persona.annualGross)}, इस महीने की सैलरी × 12 से।`,
              )}
        {persona.raise &&
          t(
            ` Revised salary ${lakhs(persona.raise.newAnnualGross)} from ${persona.raise.from}.`,
            ` ${persona.raise.from} से नई सैलरी ${lakhs(persona.raise.newAnnualGross)}।`,
          )}
        {slip.employerNps > 0 &&
          t(` Employer NPS ${rupees(slip.employerNps)} a month.`, ` कंपनी NPS हर महीने ${rupees(slip.employerNps)}।`)}{" "}
        {t("PAN and bank details are skipped.", "PAN और बैंक जानकारी नहीं ली जाती।")}
      </p>

      {byAi && (
        <Notice colour="amber" title={t("Read by AI", "AI ने पढ़ा")}>
          {t(
            "A photo, scan or unusual layout was read by AI. Check the numbers against your payslip before you go on.",
            "फ़ोटो, स्कैन या अलग तरह की स्लिप AI ने पढ़ी है। आगे बढ़ने से पहले आँकड़े अपनी स्लिप से मिला लें।",
          )}
        </Notice>
      )}

      {(slip.warnings.length > 0 || notes.length > 0) && (
        <Notice colour="amber" title={t("Please check", "कृपया जाँचें")}>
          {[...slip.warnings, ...notes].join(" ")}
        </Notice>
      )}

      <div className="button-row">
        <button type="button" className="primary" onClick={onConfirm}>
          {t("Looks right", "सही है")}
        </button>
        <button type="button" className="secondary" onClick={onRetry}>
          {t("Try another file", "दूसरी फ़ाइल चुनें")}
        </button>
      </div>
    </div>
  );
}
