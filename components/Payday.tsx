"use client";
import { useState } from "react";
import { payslipExplanation } from "@/lib/explain";
import { rupees } from "@/lib/format";
import type { PaydaySummary, Screen } from "@/lib/payday";
import { TDS_LINE, type Lang, type Persona } from "@/lib/personas";
import { salaryTax } from "@/lib/tax";
import type { UiLang } from "@/lib/langs";
import { AiExplain } from "./AiExplain";
import { fill } from "./motion";
import { Icon } from "./Icon";
import { COLOUR_LABEL, Notice, RuleLink, Row, Working, pick } from "./ui";

type Slice = { key: string; label: string; amount: number; colour: string; note?: string };

/** One payslip line as a bar: tap it to read what it means. */
function LineBar({ label, amount, of, note, tone, sign }: { label: string; amount: number; of: number; note?: string; tone: string; sign?: "-" }) {
  const [open, setOpen] = useState(false);
  const pct = of > 0 ? Math.max(1.5, Math.min(100, (Math.abs(amount) / of) * 100)) : 0;
  return (
    <li className={`linebar${open ? " open" : ""}`}>
      <button type="button" className="linebar-head" aria-expanded={note ? open : undefined} onClick={() => note && setOpen(!open)} disabled={!note}>
        <span className="linebar-label">{label}</span>
        <span className="linebar-amount">
          {sign === "-" && amount > 0 ? "−" : ""}
          {rupees(amount)}
        </span>
        <span className="linebar-track" aria-hidden="true">
          <i className={tone} style={fill(pct)} />
        </span>
        {note && <Icon name="down" size={16} />}
      </button>
      {note && (
        <p className="row-note linebar-note" hidden={!open}>
          {note}
        </p>
      )}
    </li>
  );
}

export function Payday({
  persona,
  summary,
  lang,
  go,
  replyLang,
}: {
  persona: Persona;
  summary: PaydaySummary;
  lang: Lang;
  go?: (s: Screen) => void;
  /** The language the person picked; the AI explanation is written in it. */
  replyLang?: UiLang;
}) {
  const t = pick(lang);
  const hi = lang === "hi";
  const tax = salaryTax({ grossSalary: persona.annualGross });
  const gross = summary.gross;
  const pf = persona.deductions.filter((d) => d.key === "pf").reduce((s, d) => s + d.amount, 0);
  const other = persona.deductions.filter((d) => d.key !== "pf").reduce((s, d) => s + d.amount, 0);
  const slices: Slice[] = [
    { key: "take", label: t("Take-home", "हाथ में आए"), amount: summary.takeHome, colour: "lime", note: t("What lands in your bank account.", "जो आपके बैंक खाते में आता है।") },
    { key: "pf", label: t("Provident Fund", "भविष्य निधि (PF)"), amount: pf, colour: "blue", note: t("Your retirement savings. Still your money, kept for later.", "आपकी रिटायरमेंट बचत। पैसा आपका ही है, बाद के लिए।") },
    { key: "tax", label: t("Income tax", "आयकर"), amount: persona.tdsThisMonth, colour: "amber", note: summary.message[lang] },
    { key: "other", label: t("Other deductions", "दूसरी कटौती"), amount: other, colour: "grey", note: t("Professional tax, insurance and other cuts on the slip.", "प्रोफेशनल टैक्स, बीमा और स्लिप की दूसरी कटौती।") },
  ].filter((s) => s.amount > 0);
  const [focus, setFocus] = useState<string>("take");
  const focused = slices.find((s) => s.key === focus) ?? slices[0];
  const expectedMax = Math.max(1, summary.tds.expectedMonthly, summary.tds.actualMonthly);

  return (
    <div className="stack">
      <div>
        <h1 className="greeting">{t("Your payslip", "आपकी सैलरी स्लिप")}</h1>
        <p className="muted small">{persona.month}</p>
      </div>

      <section className="card pay-split" aria-labelledby="split-title">
        <div className="pay-split-head">
          <p id="split-title" className="eyebrow">
            {t(`Where your ${rupees(gross)} goes`, `आपके ${rupees(gross)} कहाँ जाते हैं`)}
          </p>
          <p className="pay-split-big">
            <span className={`dot-${focused?.colour}`}>{rupees(focused?.amount ?? 0)}</span>
            <small>{gross > 0 && focused ? ` ${Math.round((focused.amount / gross) * 100)}%` : ""}</small>
          </p>
          <p className="muted small">{focused?.label}</p>
        </div>
        <div className="pay-split-bar" role="img" aria-label={slices.map((s) => `${s.label} ${rupees(s.amount)}`).join(", ")}>
          {slices.map((s) => (
            <button
              key={s.key}
              type="button"
              className={`seg seg-${s.colour}${focus === s.key ? " on" : ""}`}
              style={{ flexGrow: s.amount }}
              aria-label={`${s.label} ${rupees(s.amount)}`}
              onClick={() => setFocus(s.key)}
              onMouseEnter={() => setFocus(s.key)}
            />
          ))}
        </div>
        <ul className="pay-legend">
          {slices.map((s) => (
            <li key={s.key}>
              <button type="button" aria-pressed={focus === s.key} onClick={() => setFocus(s.key)}>
                <span className={`swatch seg-${s.colour}`} aria-hidden="true" />
                <span className="pay-legend-label">{s.label}</span>
                <b>{rupees(s.amount)}</b>
              </button>
            </li>
          ))}
        </ul>
        {focused?.note && <p className="small pay-split-note">{focused.note}</p>}
      </section>

      <section className="card" aria-labelledby="check-title">
        <p id="check-title" className="eyebrow">
          {t("Tax check", "टैक्स जाँच")}
        </p>
        <div className="tds-gauge" role="img" aria-label={t(`Expected ${rupees(summary.tds.expectedMonthly)} a month, cut ${rupees(summary.tds.actualMonthly)}`, `अनुमान ${rupees(summary.tds.expectedMonthly)} महीना, कटा ${rupees(summary.tds.actualMonthly)}`)}>
          <div className="tds-row">
            <span>{t("Should be cut", "कटना चाहिए")}</span>
            <span className="tds-track">
              <i className="expected" style={fill((summary.tds.expectedMonthly / expectedMax) * 100)} />
            </span>
            <b>{rupees(summary.tds.expectedMonthly)}</b>
          </div>
          <div className="tds-row">
            <span>{t("Was cut", "कटा")}</span>
            <span className="tds-track">
              <i className={`actual tone-${summary.colour}`} style={fill((summary.tds.actualMonthly / expectedMax) * 100)} />
            </span>
            <b>{rupees(summary.tds.actualMonthly)}</b>
          </div>
        </div>
        <Notice colour={summary.colour} title={COLOUR_LABEL[summary.colour][lang]}>
          {summary.message[lang]}
        </Notice>
        <RuleLink id={summary.annualTax === 0 ? "rebate-new-regime" : "tds-average-rate"} lang={lang} />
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
        <p className="muted small">
          {t(`Your yearly tax on ${rupees(persona.annualGross)}: ${rupees(summary.annualTax)}.`, `${rupees(persona.annualGross)} सालाना पर आपका टैक्स: ${rupees(summary.annualTax)}।`)}
        </p>
      </section>

      <details className="more">
        <summary>{t("Every line, explained", "हर लाइन समझें")}</summary>
      <div className="split">
        <section className="card" aria-labelledby="earn-title">
          <div className="card-head">
            <p id="earn-title" className="eyebrow">
              {t("Earnings", "कमाई")}
            </p>
            <b className="amount">{rupees(gross)}</b>
          </div>
          <ul className="linebars">
            {persona.earnings.map((e, i) => (
              <LineBar key={`${e.key}-${i}`} label={hi ? e.labelHi : e.label} amount={e.amount} of={gross} note={hi ? e.explainHi : e.explain} tone="lime" />
            ))}
          </ul>
          <p className="muted small">{t("Tap a line to see what it means.", "किसी लाइन पर टैप करें और उसका मतलब देखें।")}</p>
        </section>

        <section className="card" aria-labelledby="ded-title">
          <div className="card-head">
            <p id="ded-title" className="eyebrow">
              {t("Deductions", "कटौती")}
            </p>
            <b className="amount">−{rupees(summary.deductions)}</b>
          </div>
          <ul className="linebars">
            {persona.deductions.map((d, i) => (
              <LineBar key={`${d.key}-${i}`} label={hi ? d.labelHi : d.label} amount={d.amount} of={gross} note={hi ? d.explainHi : d.explain} tone="blue" sign="-" />
            ))}
            <LineBar label={hi ? TDS_LINE.labelHi : TDS_LINE.label} amount={persona.tdsThisMonth} of={gross} note={hi ? TDS_LINE.explainHi : TDS_LINE.explain} tone="amber" sign="-" />
          </ul>
          <div className="take-home-row">
            <span>{t("Take-home", "हाथ में आए")}</span>
            <b className="lime">{rupees(summary.takeHome)}</b>
          </div>
        </section>
      </div>
      </details>

      <AiExplain persona={persona} lang={lang} replyLang={replyLang} fallback={payslipExplanation(persona, summary, lang)} />

      {go && summary.step && (
        // One clear next step at the end of the screen, so nobody has to hunt for it.
        <button type="button" className="primary wide" onClick={() => go(summary.step!.screen)}>
          {summary.step.screen === "save"
            ? t("Next: Save tax", "आगे: टैक्स बचाएँ")
            : summary.step.screen === "regime"
              ? t("Next: Old or new regime", "आगे: पुरानी या नई व्यवस्था")
            : summary.step.screen === "plan"
              ? t("Next: Plan your raise", "आगे: बढ़ोतरी देखें")
              : t("Next: Ask a question", "आगे: सवाल पूछें")}
          <Icon name="next" />
        </button>
      )}
    </div>
  );
}
