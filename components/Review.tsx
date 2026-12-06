"use client";
import { lakhs, rupees } from "@/lib/format";
import type { Lang, Persona } from "@/lib/personas";
import { Notice, Row, pick } from "./ui";

/** Shows what the reader found on the payslip, so the employee can check it before anything else. */
export function Review({
  persona,
  lang,
  onConfirm,
  onRetry,
}: {
  persona: Persona;
  lang: Lang;
  onConfirm: () => void;
  onRetry: () => void;
}) {
  const t = pick(lang);
  const hi = lang === "hi";
  const slip = persona.slip;
  const who = [slip.name, slip.designation, slip.location, slip.month].filter(Boolean).join(" · ");

  return (
    <div className="stack">
      <div>
        <h1 className="greeting">{t("Here's what we read", "हमने यह पढ़ा")}</h1>
        {who && <p className="muted small">{who}</p>}
      </div>

      <section className="card">
        <p className="eyebrow">{t("Earnings, this month", "कमाई, इस महीने")}</p>
        {persona.earnings.map((e) => (
          <Row key={e.key} label={hi ? e.labelHi : e.label} amount={e.amount} />
        ))}
        <p className="eyebrow spaced">{t("Deductions", "कटौती")}</p>
        {persona.deductions.map((d) => (
          <Row key={d.key} label={hi ? d.labelHi : d.label} amount={d.amount} sign="-" />
        ))}
        <Row label={t("Income tax (TDS)", "आयकर (TDS)")} amount={persona.tdsThisMonth} sign="-" />
        <Row label={t("Take-home", "हाथ में आए")} amount={slip.net} strong />
      </section>

      <p className="muted small">
        {slip.annualGrossPrinted
          ? t(`Annual salary ${lakhs(persona.annualGross)}, from the slip.`, `सालाना सैलरी ${lakhs(persona.annualGross)}, स्लिप से।`)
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

      {slip.warnings.length > 0 && (
        <Notice colour="amber" title={t("Please check", "कृपया जाँचें")}>
          {slip.warnings.join(" ")}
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
