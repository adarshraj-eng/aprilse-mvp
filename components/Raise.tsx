"use client";
import { useCallback, useId, useMemo } from "react";
import { lakhs, rupees } from "@/lib/format";
import { monthlyPay } from "@/lib/payday";
import type { Lang, Persona } from "@/lib/personas";
import { ZERO_TAX_GROSS, marginalReliefEndGross, raiseImpact, salaryTax } from "@/lib/tax";
import { Icon } from "./Icon";
import { fill, useCountUp } from "./motion";
import { AskAbout, Notice, Working, pick } from "./ui";

const RELIEF_END = marginalReliefEndGross();

export function raiseRange(p: Persona) {
  const step = p.annualGross < 5_00_000 ? 5_000 : 10_000;
  const max = Math.ceil((p.annualGross * 1.75) / step) * step;
  return { min: p.annualGross, max, step };
}

/** Tax for every salary on the slider's range, as an SVG line, with a dot at the chosen salary. */
function TaxCurve({ min, max, salary, lang }: { min: number; max: number; salary: number; lang: "en" | "hi" }) {
  const t = pick(lang);
  const pts = useMemo(() => {
    const n = 48;
    return Array.from({ length: n + 1 }, (_, i) => {
      const g = min + ((max - min) * i) / n;
      return { g, tax: salaryTax({ grossSalary: g }).total };
    });
  }, [min, max]);
  const top = Math.max(1, ...pts.map((p) => p.tax));
  const x = (g: number) => ((g - min) / Math.max(1, max - min)) * 300;
  const y = (tax: number) => 96 - (tax / top) * 88;
  const line = pts.map((p) => `${x(p.g).toFixed(1)},${y(p.tax).toFixed(1)}`).join(" ");
  const now = salaryTax({ grossSalary: salary }).total;
  const zx = x(ZERO_TAX_GROSS);
  return (
    <figure className="tax-curve">
      <div className="curve-plot">
        <svg viewBox="0 0 300 100" preserveAspectRatio="none" role="img" aria-label={t(`Tax a year at every salary from ${lakhs(min)} to ${lakhs(max)}; at ${lakhs(salary)} it is ${rupees(now)}`, `${lakhs(min)} से ${lakhs(max)} तक हर सैलरी पर साल का टैक्स; ${lakhs(salary)} पर ${rupees(now)}`)}>
          {zx > 0 && zx < 300 && <rect x="0" y="0" width={zx} height="100" className="curve-free" />}
          <polyline points={`0,100 ${line} 300,100`} className="curve-area" />
          <polyline points={line} className="curve-line" vectorEffect="non-scaling-stroke" />
          <line x1={x(salary)} x2={x(salary)} y1="0" y2="100" className="curve-cursor" vectorEffect="non-scaling-stroke" />
        </svg>
        <span className="curve-at" style={{ transform: `translate(${(x(salary) / 300) * 100}%, ${y(now)}%)` }} aria-hidden="true">
          <span className="curve-dot" />
        </span>
      </div>
      <figcaption className="curve-caption">
        {zx > 0 && zx < 300 ? <span className="curve-free-label">{t("Tax-free zone", "टैक्स-फ़्री ज़ोन")}</span> : <span />}
        <span>
          {t("Tax a year at ", "साल का टैक्स, ")}
          {lakhs(salary)}: <b>{rupees(now)}</b>
        </span>
      </figcaption>
    </figure>
  );
}

export function Raise({
  persona,
  lang,
  salary,
  setSalary,
  onCut,
  onAsk,
}: {
  persona: Persona;
  lang: Lang;
  salary: number;
  setSalary: (n: number) => void;
  /** Takes the salary on the slider to the Save tax screen. */
  onCut: (salary: number) => void;
  onAsk?: (q: string, chipId?: string) => void;
}) {
  const t = pick(lang);
  const sliderId = useId();
  const { min, max, step } = raiseRange(persona);
  const impact = raiseImpact(persona.annualGross, salary);
  const before = monthlyPay(persona, persona.annualGross);
  const after = monthlyPay(persona, salary);
  const pos = (v: number) => `${((v - min) / (max - min)) * 100}%`;
  const inRange = (v: number) => v > min && v < max;
  const fmtL = useCallback((n: number) => lakhs(Math.round(n / step) * step), [step]);
  const bigRef = useCountUp(salary, fmtL);
  const presets = [
    ...[10, 20, 30].map((pc) => ({ label: `+${pc}%`, value: Math.min(max, Math.round((persona.annualGross * (1 + pc / 100)) / step) * step) })),
    ...(persona.raise ? [{ label: t("Appraisal letter", "अप्रेज़ल लेटर"), value: persona.raise.newAnnualGross }] : []),
  ];
  const keepTop = Math.max(1, impact.raise, impact.extraTax);
  const takeTop = Math.max(1, before.takeHome, after.takeHome);

  let notice: { colour: "green" | "amber" | "red"; title: string; body: string };
  if (impact.raise === 0) {
    notice = {
      colour: "green",
      title: t("Move the slider", "स्लाइडर खिसकाएँ"),
      body: t("See what a raise does to your tax and take-home.", "देखें बढ़ी सैलरी से टैक्स और हाथ में आने वाला पैसा कैसे बदलता है।"),
    };
  } else if (impact.keptAfterTax < 0) {
    notice = {
      colour: "red",
      title: t("This raise leaves you with less", "इस बढ़ोतरी से हाथ में कम आएगा"),
      body: t(
        `Tax rises by ${rupees(impact.extraTax)}, more than the ${rupees(impact.raise)} raise. Between ${lakhs(
          ZERO_TAX_GROSS,
        )} and ${lakhs(RELIEF_END)}, almost every extra rupee goes in tax. Moving some pay into SmartPerks or NPS fixes this.`,
        `टैक्स ${rupees(impact.extraTax)} बढ़ता है, जो ${rupees(impact.raise)} की बढ़ोतरी से ज़्यादा है। ${lakhs(
          ZERO_TAX_GROSS,
        )} से ${lakhs(RELIEF_END)} के बीच लगभग हर अतिरिक्त रुपया टैक्स में जाता है। कुछ सैलरी SmartPerks या NPS में डालने से यह ठीक हो जाता है।`,
      ),
    };
  } else if (impact.inMarginalReliefZone) {
    // Compared with a salary of exactly ₹12.75L, where tax is ₹0. With the 4% cess on top,
    // every salary in this zone keeps less than ₹12.75L would.
    const lessThanLine = impact.after.total - (salary - ZERO_TAX_GROSS);
    const line = lakhs(ZERO_TAX_GROSS);
    notice = {
      colour: "red",
      title: t("You're in the marginal relief zone", "आप मार्जिनल रिलीफ ज़ोन में हैं"),
      body: t(
        `Between ${line} and ${lakhs(RELIEF_END)}, every extra rupee of salary goes in tax, plus cess. At ${lakhs(
          salary,
        )} you'd keep ${rupees(lessThanLine)} less a year than at ${line}. Moving some pay into SmartPerks or NPS fixes this.`,
        `${line} से ${lakhs(RELIEF_END)} के बीच हर अतिरिक्त रुपया टैक्स में जाता है, ऊपर से सेस भी। ${lakhs(
          salary,
        )} पर आपके पास ${line} से साल में ${rupees(lessThanLine)} कम बचेंगे। कुछ सैलरी SmartPerks या NPS में डालने से यह ठीक हो जाता है।`,
      ),
    };
  } else if (impact.after.total === 0) {
    notice = {
      colour: "green",
      title: t("Still tax-free", "अब भी टैक्स नहीं"),
      body: t(
        `Up to ${lakhs(ZERO_TAX_GROSS)} a year, tax is ₹0. You keep the whole raise, apart from PF.`,
        `${lakhs(ZERO_TAX_GROSS)} सालाना तक टैक्स ₹0 है। PF को छोड़कर पूरी बढ़ोतरी आपकी।`,
      ),
    };
  } else if (impact.crossesZeroTaxLine) {
    notice = {
      colour: "amber",
      title: t(`This raise crosses ${lakhs(ZERO_TAX_GROSS)}`, `यह बढ़ोतरी ${lakhs(ZERO_TAX_GROSS)} पार करती है`),
      body: t(
        `Above ${lakhs(ZERO_TAX_GROSS)} tax starts: ${rupees(impact.extraTax)} a year on this salary. Moving part of your pay into SmartPerks or employer NPS can bring it down.`,
        `${lakhs(ZERO_TAX_GROSS)} से ऊपर टैक्स शुरू होता है: इस सैलरी पर साल का ${rupees(impact.extraTax)}। सैलरी का कुछ हिस्सा SmartPerks या कंपनी के NPS में डालकर इसे कम किया जा सकता है।`,
      ),
    };
  } else {
    notice = {
      colour: "amber",
      title: t("More tax on this raise", "इस बढ़ोतरी पर ज़्यादा टैक्स"),
      body: t(
        `Tax rises by ${rupees(impact.extraTax)} a year. You keep ${rupees(impact.keptAfterTax)} of the raise.`,
        `साल का टैक्स ${rupees(impact.extraTax)} बढ़ता है। बढ़ोतरी में से ${rupees(impact.keptAfterTax)} आपके पास रहते हैं।`,
      ),
    };
  }

  return (
    <div className="stack">
      <div>
        <h1 className="greeting">{t("Plan a raise", "बढ़ोतरी की योजना")}</h1>
        <p className="muted small">
          {persona.raise
            ? t(
                `Your appraisal letter: ${lakhs(persona.raise.newAnnualGross)} from ${persona.raise.from}`,
                `आपका अप्रेज़ल लेटर: ${persona.raise.from} से ${lakhs(persona.raise.newAnnualGross)}`,
              )
            : t("What if your salary goes up?", "अगर सैलरी बढ़े तो?")}
        </p>
      </div>

      <section className="card">
        <label htmlFor={sliderId} className="eyebrow">
          {t("New salary a year", "नई सालाना सैलरी")}
        </label>
        <p className="big-number">
          <span ref={bigRef}>{lakhs(salary)}</span>
          {impact.raise > 0 && <span className="raise-pct">+{Math.round((impact.raise / persona.annualGross) * 100)}%</span>}
        </p>
        <div className="preset-chips" role="group" aria-label={t("Quick picks", "झटपट चुनें")}>
          {presets.map((p) => (
            <button key={p.label} type="button" className="preset-chip" aria-pressed={salary === p.value} onClick={() => setSalary(p.value)}>
              {p.label}
            </button>
          ))}
        </div>
        <input
          id={sliderId}
          className="slider"
          type="range"
          min={min}
          max={max}
          step={step}
          value={salary}
          aria-valuetext={`${lakhs(salary)} a year`}
          onChange={(e) => setSalary(Number(e.target.value))}
        />
        <div className="track" aria-hidden="true">
          {inRange(ZERO_TAX_GROSS) && (
            <span className="zone" style={{ left: pos(ZERO_TAX_GROSS), width: `calc(${pos(Math.min(RELIEF_END, max))} - ${pos(ZERO_TAX_GROSS)})` }} />
          )}
          {inRange(ZERO_TAX_GROSS) && (
            <span className="marker" style={{ left: pos(ZERO_TAX_GROSS) }}>
              <span className="marker-label">{t("Tax starts ₹12.75L", "टैक्स शुरू ₹12.75L")}</span>
            </span>
          )}
        </div>
        <div className="track-ends muted small">
          <span>{t(`Now ${lakhs(min)}`, `अभी ${lakhs(min)}`)}</span>
          <span>{lakhs(max)}</span>
        </div>
        <TaxCurve min={min} max={max} salary={salary} lang={lang} />
      </section>

      <Notice colour={notice.colour} title={notice.title}>
        {notice.body}
      </Notice>

      <section className="card">
        <p className="eyebrow">{t("What changes", "क्या बदलेगा")}</p>
        <div className="flow-bars">
          <div className="flow">
            <span className="flow-label">{t("Raise for the year", "साल की बढ़ोतरी")}</span>
            <span className="flow-track">
              <i className="up" style={fill((impact.raise / keepTop) * 100)} />
            </span>
            <b>+{rupees(impact.raise)}</b>
          </div>
          <div className="flow">
            <span className="flow-label">{t("Extra tax for the year", "साल का अतिरिक्त टैक्स")}</span>
            <span className="flow-track">
              <i className="down" style={fill((impact.extraTax / keepTop) * 100)} />
            </span>
            <b className="amber-text">−{rupees(impact.extraTax)}</b>
          </div>
          <div className="flow total">
            <span className="flow-label">{t("You keep (before PF)", "आपके पास (PF से पहले)")}</span>
            <span className="flow-track">
              <i className={impact.keptAfterTax < 0 ? "neg" : "keep"} style={fill((Math.abs(impact.keptAfterTax) / keepTop) * 100)} />
            </span>
            <b className={impact.keptAfterTax < 0 ? "red-text" : "lime"}>{rupees(impact.keptAfterTax)}</b>
          </div>
        </div>
        <div className="takehome-compare">
          <div>
            <span className="muted small">{t("Take-home a month, now", "हर महीने हाथ में, अभी")}</span>
            <span className="th-col" style={{ height: `${Math.round(20 + 90 * Math.max(0, before.takeHome / takeTop))}px` }} />
            <b>{rupees(before.takeHome)}</b>
          </div>
          <div className="after">
            <span className="muted small">{t("Take-home a month, after", "हर महीने हाथ में, बाद में")}</span>
            <span className="th-col" style={{ height: `${Math.round(20 + 90 * Math.max(0, after.takeHome / takeTop))}px` }} />
            <b className="lime">{rupees(after.takeHome)}</b>
          </div>
          <p className="th-diff">
            {after.takeHome >= before.takeHome ? "+" : "−"}
            {rupees(Math.abs(after.takeHome - before.takeHome))}
            <span className="muted small">{t(" a month", " हर महीने")}</span>
          </p>
        </div>
        <Working lines={impact.after.working} lang={lang} />
        {persona.raise && (
          <p className="muted small">
            {t(
              `The raise starts in ${persona.raise.from}, the next tax year. Worked out on 2026-27 rules; Budget 2027 could change them.`,
              `बढ़ोतरी ${persona.raise.from} से, यानी अगले टैक्स साल से है। 2026-27 के नियमों से निकाला गया; बजट 2027 इन्हें बदल सकता है।`,
            )}
          </p>
        )}
      </section>

      {impact.after.total > 0 && (
        <button type="button" className="primary wide" onClick={() => onCut(salary)}>
          {t(`Cut this ${rupees(impact.after.total)} tax`, `यह ${rupees(impact.after.total)} टैक्स घटाएँ`)}
          <Icon name="next" />
        </button>
      )}

      {onAsk &&
        (persona.raise && salary === persona.raise.newAnnualGross ? (
          <AskAbout question={t("What happens to my tax after the raise?", "बढ़ी सैलरी पर मेरा टैक्स कितना होगा?")} chipId="raise-tax" onAsk={onAsk} />
        ) : (
          <AskAbout question={t(`What would my tax be at ${lakhs(salary)}?`, `${lakhs(salary)} पर मेरा टैक्स कितना होगा?`)} onAsk={onAsk} />
        ))}
    </div>
  );
}
