"use client";
import type { ReactNode } from "react";
import { lakhs, rupees } from "@/lib/format";
import { MONTHS } from "@/lib/i18n";
import type { PaydaySummary, Screen } from "@/lib/payday";
import { monthOrder, type PayslipRead } from "@/lib/payslip";
import type { Lang, Persona } from "@/lib/personas";
import { RULES } from "@/lib/tax";
import type { YearSoFar } from "@/lib/year";
import { YearCard } from "./Review";
import { fill } from "./motion";
import { RuleLink, pick } from "./ui";

const SHORT = [
  ["Apr", "अप्रै"],
  ["May", "मई"],
  ["Jun", "जून"],
  ["Jul", "जुल"],
  ["Aug", "अग"],
  ["Sep", "सित"],
  ["Oct", "अक्टू"],
  ["Nov", "नव"],
  ["Dec", "दिस"],
  ["Jan", "जन"],
  ["Feb", "फ़र"],
  ["Mar", "मार्च"],
] as const;

/** Your year: the tax year month by month, and the tax cut so far against the tax due. */
export function Year({
  persona,
  summary,
  months,
  year,
  lang,
  go,
  add,
}: {
  persona: Persona;
  summary: PaydaySummary;
  /** This person's payslips in the tax year, up to the one on screen. */
  months: PayslipRead[];
  year: YearSoFar | null;
  lang: Lang;
  go: (s: Screen) => void;
  /** The upload button, for more months. */
  add: ReactNode;
}) {
  const t = pick(lang);
  // April is column 0.
  const byColumn = new Map(months.map((m) => [(((monthOrder(m.month) ?? 0) % 12) + 9) % 12, m]));
  const at = monthOrder(persona.slip.month);
  const now = at === null ? -1 : ((at % 12) + 9) % 12;
  const top = Math.max(1, summary.takeHome, ...months.map((m) => m.net));
  const most = year ? Math.max(1, year.tdsCut, year.taxDue) : 1;
  return (
    <div className="stack">
      <div>
        <h1 className="greeting">{t("Your year", "आपका साल")}</h1>
        <p className="muted small">{t(`Tax year ${year?.taxYear ?? RULES.year}, April to March`, `टैक्स साल ${year?.taxYear ?? RULES.year}, अप्रैल से मार्च`)}</p>
      </div>

      <dl className="year-facts">
        <div>
          <dt>{t("Pay this year", "इस साल की सैलरी")}</dt>
          <dd>{lakhs(persona.annualGross)}</dd>
        </div>
        <div>
          <dt>{t("Tax this year", "इस साल का टैक्स")}</dt>
          <dd className={summary.annualTax ? undefined : "zero"}>{rupees(summary.annualTax)}</dd>
        </div>
      </dl>

      <section className="card" aria-labelledby="months-title">
        <h2 id="months-title" className="section-title">
          {t("Take-home, month by month", "हर महीने हाथ में")}
        </h2>
        <ol className="year-months">
          {SHORT.map((m, i) => {
            const slip = byColumn.get(i);
            return (
              <li key={m[0]} data-on={i === now || undefined} aria-label={slip ? `${slip.month}: ${rupees(slip.net)}` : t(`${MONTHS[(i + 3) % 12]}: no payslip yet`, `${m[1]}: स्लिप नहीं`)} title={slip ? `${slip.month}: ${rupees(slip.net)}` : undefined}>
                <span className={slip ? "year-bar" : "year-bar empty"} style={{ height: `${slip ? Math.max(6, (slip.net / top) * 100) : 100}%`, animationDelay: `${i * 30}ms` }} />
                <span className="year-month">{lang === "hi" ? m[1] : m[0]}</span>
              </li>
            );
          })}
        </ol>
        <div className="year-add">
          <p className="muted small">{t(`${months.length || 1} of 12 months added`, `12 में से ${months.length || 1} महीने जुड़े`)}</p>
          {add}
        </div>
      </section>

      {year ? (
        <section className="card" aria-labelledby="sofar-title">
          <h2 id="sofar-title" className="section-title">
            {t("Tax so far", "अब तक का टैक्स")}
          </h2>
          <div className="mini-bars">
            <span>{t("Due so far", "अब तक बनता")}</span>
            <span className="mini-track">
              <i style={fill((year.taxDue / most) * 100)} />
            </span>
            <b>{rupees(year.taxDue)}</b>
            <span>{t("Cut so far", "अब तक कटा")}</span>
            <span className="mini-track">
              <i className="was" style={fill((year.tdsCut / most) * 100)} />
            </span>
            <b>{rupees(year.tdsCut)}</b>
          </div>
          <YearCard year={year} lang={lang} />
          <RuleLink id="tds-average-rate" lang={lang} />
        </section>
      ) : (
        <p className="muted small">{t("Add another month and AprilSe checks the tax cut across the year, not just this month.", "एक और महीना जोड़ें, और AprilSe सिर्फ़ इस महीने की नहीं, पूरे साल की टैक्स कटौती जाँचेगा।")}</p>
      )}

      <button type="button" className="secondary wide" onClick={() => go("switch")}>
        {t("Changed jobs this year? Check both", "इस साल नौकरी बदली? दोनों जाँचें")}
      </button>
    </div>
  );
}
