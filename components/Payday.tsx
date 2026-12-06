"use client";
import { payslipExplanation } from "@/lib/explain";
import { rupees } from "@/lib/format";
import type { PaydaySummary, Screen } from "@/lib/payday";
import { TDS_LINE, type Lang, type Persona } from "@/lib/personas";
import { salaryTax } from "@/lib/tax";
import { AiExplain } from "./AiExplain";
import { Icon } from "./Icon";
import { AskAbout, COLOUR_LABEL, Notice, Row, Working, pick } from "./ui";

export function Payday({
  persona,
  summary,
  lang,
  go,
  onAsk,
}: {
  persona: Persona;
  summary: PaydaySummary;
  lang: Lang;
  go?: (s: Screen) => void;
  onAsk?: (q: string, chipId?: string) => void;
}) {
  const t = pick(lang);
  const hi = lang === "hi";
  const tax = salaryTax({ grossSalary: persona.annualGross });

  return (
    <div className="stack">
      <div>
        <h1 className="greeting">{t("your payslip", "आपकी सैलरी स्लिप")}</h1>
        <p className="muted small">
          {t(`${persona.month} payslip, line by line`, `${persona.month} की सैलरी स्लिप, हर लाइन समझें`)}
        </p>
      </div>

      <AiExplain persona={persona} lang={lang} fallback={payslipExplanation(persona, summary, lang)} />

      <section className="card" aria-label={t("Earnings", "कमाई")}>
        <p className="eyebrow">{t("Earnings", "कमाई")}</p>
        {persona.earnings.map((e) => (
          <Row key={e.key} label={hi ? e.labelHi : e.label} amount={e.amount} note={hi ? e.explainHi : e.explain} />
        ))}
        <Row label={t("Total pay", "कुल सैलरी")} amount={summary.gross} strong />
      </section>

      <section className="card" aria-label={t("Deductions", "कटौती")}>
        <p className="eyebrow">{t("Deductions", "कटौती")}</p>
        {persona.deductions.map((d) => (
          <Row
            key={d.key}
            label={hi ? d.labelHi : d.label}
            amount={d.amount}
            sign="-"
            note={hi ? d.explainHi : d.explain}
          />
        ))}
        <Row
          label={hi ? TDS_LINE.labelHi : TDS_LINE.label}
          amount={persona.tdsThisMonth}
          sign="-"
          note={hi ? TDS_LINE.explainHi : TDS_LINE.explain}
        />
        <Row label={t("Take-home", "हाथ में आए")} amount={summary.takeHome} strong />
      </section>

      <section className="card" aria-label={t("Tax check", "टैक्स जाँच")}>
        <Notice colour={summary.colour} title={COLOUR_LABEL[summary.colour][lang]}>
          {summary.message[lang]}
        </Notice>
        <Working
          lines={tax.working}
          lang={lang}
          extra={
            <>
              <Row label={t("Expected tax a month", "हर महीने अनुमानित टैक्स")} amount={summary.tds.expectedMonthly} />
              <Row label={t("Cut this month", "इस महीने कटा")} amount={summary.tds.actualMonthly} />
            </>
          }
        />
      </section>

      <p className="muted small">
        {t(
          `Your yearly tax on ${rupees(persona.annualGross)}: ${rupees(summary.annualTax)}.`,
          `${rupees(persona.annualGross)} सालाना पर आपका टैक्स: ${rupees(summary.annualTax)}।`,
        )}
      </p>

      {onAsk && (
        <AskAbout question={t("Explain my payslip", "मेरी सैलरी स्लिप समझाइए")} chipId="explain-slip" onAsk={onAsk} />
      )}

      {go && summary.step && (
        // One clear next step at the end of the screen, so nobody has to hunt for it.
        <button type="button" className="primary wide" onClick={() => go(summary.step!.screen)}>
          {summary.step.screen === "save"
            ? t("next: save tax", "आगे: टैक्स बचाएँ")
            : summary.step.screen === "plan"
              ? t("next: plan your raise", "आगे: बढ़ोतरी देखें")
              : t("next: ask a question", "आगे: सवाल पूछें")}
          <Icon name="next" />
        </button>
      )}
    </div>
  );
}
