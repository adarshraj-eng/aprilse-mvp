"use client";
import { lakhs, rupees } from "@/lib/format";
import { useState } from "react";
import { correctSlip, countAsTax, maybeTax, type PayslipRead } from "@/lib/payslip";
import type { Lang, Persona } from "@/lib/personas";
import type { YearSoFar } from "@/lib/year";
import { Icon } from "./Icon";
import { Notice, Row, pick } from "./ui";

const YEAR_STATUS: Record<YearSoFar["status"], { colour: "green" | "amber" | "red"; en: string; hi: string }> = {
  ok: { colour: "green", en: "On track", hi: "सही चल रहा है" },
  "too-low": { colour: "amber", en: "Too little tax cut", hi: "कम टैक्स कटा" },
  "too-high": { colour: "amber", en: "More tax cut than needed", hi: "ज़रूरत से ज़्यादा टैक्स कटा" },
  "wrongly-cut": { colour: "red", en: "Tax cut that isn't owed", hi: "टैक्स कटा जो बनता नहीं" },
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

/** One number to correct, next to its label. */
function EditRow({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  return (
    <label className="edit-row">
      <span>{label}</span>
      <span className="money-input">
        ₹
        <input inputMode="numeric" value={value} onChange={(e) => onChange(e.target.value.replace(/[^\d]/g, "").slice(0, 9))} />
      </span>
    </label>
  );
}

/** Corrects any line the reader got wrong, or the tax if it was missed. */
function EditSlip({ slip, lang, onSave, onCancel }: { slip: PayslipRead; lang: Lang; onSave: (s: PayslipRead) => void; onCancel: () => void }) {
  const t = pick(lang);
  const text = (n: number) => String(Math.round(n));
  const [earn, setEarn] = useState(() => slip.earnings.map((e) => text(e.amount)));
  const [ded, setDed] = useState(() => slip.deductions.map((d) => text(d.amount)));
  const [tds, setTds] = useState(() => text(slip.tds));
  const next = correctSlip(slip, { earnings: earn.map(Number), deductions: ded.map(Number), tds: Number(tds) });
  const swap = (xs: string[], i: number, v: string) => xs.map((x, k) => (k === i ? v : x));
  return (
    <form
      className="card stack"
      onSubmit={(e) => {
        e.preventDefault();
        onSave(next);
      }}
    >
      <EditRow label={t("Income tax (TDS)", "आयकर (TDS)")} value={tds} onChange={setTds} />
      <p className="eyebrow">{t("Earnings, this month", "कमाई, इस महीने")}</p>
      {slip.earnings.map((e, i) => (
        <EditRow key={i} label={e.label} value={earn[i]} onChange={(v) => setEarn(swap(earn, i, v))} />
      ))}
      {slip.deductions.length > 0 && <p className="eyebrow">{t("Deductions", "कटौती")}</p>}
      {slip.deductions.map((d, i) => (
        <EditRow key={i} label={d.label} value={ded[i]} onChange={(v) => setDed(swap(ded, i, v))} />
      ))}
      <Row label={t("Take-home", "हाथ में आए")} amount={next.net} strong />
      <div className="button-row">
        <button type="submit" className="primary">
          {t("Save", "सेव करें")}
        </button>
        <button type="button" className="secondary" onClick={onCancel}>
          {t("Cancel", "रद्द करें")}
        </button>
      </div>
    </form>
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
  onCorrect,
}: {
  persona: Persona;
  slips?: PayslipRead[];
  notes?: string[];
  year?: YearSoFar | null;
  lang: Lang;
  onConfirm: () => void;
  onRetry: () => void;
  /** Takes the payslip with the person's corrections. */
  onCorrect?: (s: PayslipRead) => void;
}) {
  const t = pick(lang);
  const [editing, setEditing] = useState(false);
  const [notTax, setNotTax] = useState(false);
  const hi = lang === "hi";
  const slip = persona.slip;
  const suspect = onCorrect && !notTax ? maybeTax(slip) : -1;
  const suspectLine = slip.deductions[suspect];
  const many = slips.length > 1;
  const who = [slip.name, slip.designation, slip.location, many ? null : slip.month].filter(Boolean).join(" · ");
  const byAi = slips.some((s) => s.source === "ai");

  return (
    <div className="stack">
      <div>
        <h1 className="greeting">
          {many ? t(`We found ${slips.length} payslips`, `${slips.length} सैलरी स्लिप मिलीं`) : t("Here's what we read", "हमने यह पढ़ा")}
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
                {i === 0 && <span className="tag">{t("Latest", "नया")}</span>}
                {s.source === "ai" && <span className="tag tag-ai">AI</span>}
              </span>
              <span className="amount">{rupees(s.net)}</span>
              <span className="amount">{rupees(s.tds)}</span>
            </div>
          ))}
        </section>
      )}

      {year && <YearCard year={year} lang={lang} />}

      {suspectLine && !editing && (
        <section className="card stack" aria-labelledby="maybe-tax">
          <h2 id="maybe-tax" className="section-title">
            {t("Is this your income tax?", "क्या यह आपका आयकर है?")}
          </h2>
          <Row label={suspectLine.label} amount={suspectLine.amount} sign="-" strong />
          <div className="button-row">
            <button type="button" className="primary" onClick={() => onCorrect?.(countAsTax(slip, suspect))}>
              {t("Yes, it's tax", "हाँ, यह टैक्स है")}
            </button>
            <button type="button" className="secondary" onClick={() => setNotTax(true)}>
              {t("No", "नहीं")}
            </button>
          </div>
        </section>
      )}

      {editing && onCorrect ? (
        <EditSlip
          slip={slip}
          lang={lang}
          onCancel={() => setEditing(false)}
          onSave={(s) => {
            setEditing(false);
            onCorrect(s);
          }}
        />
      ) : (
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
        {onCorrect && (
          <button type="button" className="rule-link" onClick={() => setEditing(true)}>
            <Icon name="swap" size={16} />
            {t("Something's wrong? Fix a number", "कुछ गलत है? नंबर ठीक करें")}
          </button>
        )}
      </section>
      )}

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
