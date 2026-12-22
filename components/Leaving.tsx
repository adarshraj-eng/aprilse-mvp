"use client";
import { useId, useMemo, useState } from "react";
import { ADVANCE_MAX, fnfEstimate, type FnfLine } from "@/lib/fnf";
import { rupees } from "@/lib/format";
import { monthOrder } from "@/lib/payslip";
import { regularEarnings, type Lang, type Persona } from "@/lib/personas";
import { Icon } from "./Icon";
import { fill, useCountUp } from "./motion";
import { AskAbout, Notice, RuleLink, pick } from "./ui";

const LINE: Record<FnfLine["key"], { en: string; hi: string }> = {
  salary: { en: "Salary for days worked", hi: "काम के दिनों की सैलरी" },
  bills: { en: "Bills to be paid back", hi: "बिलों का भुगतान" },
  leave: { en: "Leave encashment", hi: "छुट्टियों का पैसा" },
  gratuity: { en: "Gratuity", hi: "ग्रेच्युटी" },
  bonus: { en: "Bonus or variable pay", hi: "बोनस या वेरिएबल पे" },
  notice: { en: "Notice not served", hi: "नोटिस पूरा न करने की कटौती" },
  assets: { en: "Laptop or other assets", hi: "लैपटॉप या अन्य सामान" },
  loans: { en: "Loans and advances", hi: "लोन और एडवांस" },
  tax: { en: "Income tax (TDS)", hi: "आयकर (TDS)" },
};

const HI_MONTHS = ["जनवरी", "फ़रवरी", "मार्च", "अप्रैल", "मई", "जून", "जुलाई", "अगस्त", "सितंबर", "अक्टूबर", "नवंबर", "दिसंबर"];
const EN_MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
/** "2027-02-02" → "2 Feb 2027" (or the Hindi month). */
const day = (iso: string, lang: Lang) => {
  const [y, m, d] = iso.split("-").map(Number);
  return `${d} ${lang === "hi" ? HI_MONTHS[m - 1] : EN_MONTHS[m - 1]} ${y}`;
};
const pad = (n: number) => String(n).padStart(2, "0");
/** The last day of the month after the payslip's month: a likely last working day to start from. */
function defaultLastDay(month: string): string {
  const o = monthOrder(month);
  const next = o === null ? null : o + 1;
  if (next === null) return "";
  const y = Math.floor(next / 12);
  const m = (next % 12) + 1;
  return `${y}-${pad(m)}-${pad(new Date(Date.UTC(y, m, 0)).getUTCDate())}`;
}

function NumberField({ label, value, onChange, suffix, money, hint }: { label: string; value: number; onChange: (n: number) => void; suffix?: string; money?: boolean; hint?: string }) {
  const id = useId();
  return (
    <label className="field" htmlFor={id}>
      <span className="field-label">{label}</span>
      <span className="money-input">
        {money && <span aria-hidden="true">₹</span>}
        <input
          id={id}
          inputMode="numeric"
          value={value ? (money ? value.toLocaleString("en-IN") : String(value)) : ""}
          placeholder="0"
          onChange={(e) => {
            const digits = e.target.value.replace(/[^\d]/g, "").slice(0, money ? 9 : 4);
            onChange(digits ? Number(digits) : 0);
          }}
        />
        {suffix && <span className="muted small">{suffix}</span>}
      </span>
      {hint && <span className="muted small">{hint}</span>}
    </label>
  );
}

function DateField({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  const id = useId();
  return (
    <label className="field" htmlFor={id}>
      <span className="field-label">{label}</span>
      <input id={id} type="date" value={value} onChange={(e) => onChange(e.target.value)} />
    </label>
  );
}

/** What the person enters; tests and the translation harvest can start from any of these. */
export type LeavingStart = {
  joined: string;
  lastDay: string;
  noticeDays: number;
  servedDays: number;
  leaveDays: number;
  bonus: number;
  bills: number;
  assetsReturned: boolean;
  assetRecovery: number;
  loans: number;
  fixedTerm: boolean;
  recoveryOn: "gross" | "basic";
  requested: boolean;
};

export function Leaving({ persona, lang, onAsk, initial = {} }: { persona: Persona; lang: Lang; onAsk?: (q: string, chipId?: string) => void; initial?: Partial<LeavingStart> }) {
  const t = pick(lang);
  // Pay from the payslip: regular monthly pay (no one-off bonus) and basic + DA.
  const regular = regularEarnings(persona);
  const monthlyGross = regular.reduce((s, e) => s + e.amount, 0);
  const monthlyBasicDa = regular.filter((e) => e.key === "basic" || e.key === "da").reduce((s, e) => s + e.amount, 0);

  const [joined, setJoined] = useState(initial.joined ?? persona.slip.joined ?? "");
  const [lastDay, setLastDay] = useState(initial.lastDay ?? defaultLastDay(persona.month));
  const [noticeDays, setNoticeDays] = useState(initial.noticeDays ?? 60);
  const [servedDays, setServedDays] = useState(initial.servedDays ?? 60);
  const [leaveDays, setLeaveDays] = useState(initial.leaveDays ?? 12);
  const [bonus, setBonus] = useState(initial.bonus ?? 0);
  const [bills, setBills] = useState(initial.bills ?? 0);
  const [assetsReturned, setAssetsReturned] = useState(initial.assetsReturned ?? true);
  const [assetRecovery, setAssetRecovery] = useState(initial.assetRecovery ?? 0);
  const [loans, setLoans] = useState(initial.loans ?? 0);
  const [fixedTerm, setFixedTerm] = useState(initial.fixedTerm ?? false);
  const [recoveryOn, setRecoveryOn] = useState<"gross" | "basic">(initial.recoveryOn ?? "gross");
  const [requested, setRequested] = useState(initial.requested ?? false);

  const valid = /^\d{4}-\d{2}-\d{2}$/.test(joined) && /^\d{4}-\d{2}-\d{2}$/.test(lastDay) && joined < lastDay;
  const f = useMemo(
    () =>
      valid
        ? fnfEstimate({ monthlyGross, monthlyBasicDa, joined, lastDay, noticeDays, servedDays: Math.min(servedDays, noticeDays), recoveryOn, leaveDays, bonus, reimbursements: bills, assetsReturned, assetRecovery, loans, fixedTerm })
        : null,
    [valid, monthlyGross, monthlyBasicDa, joined, lastDay, noticeDays, servedDays, recoveryOn, leaveDays, bonus, bills, assetsReturned, assetRecovery, loans, fixedTerm],
  );
  const netRef = useCountUp(f?.net ?? 0, (n) => rupees(Math.round(n)));

  const plus = f ? f.lines.filter((l) => l.kind !== "minus") : [];
  const minus = f ? f.lines.filter((l) => l.kind === "minus") : [];
  const top = f ? Math.max(1, f.earned + f.policy) : 1;
  const w = (n: number) => Math.max(1.5, (n / top) * 100);
  const g = f?.gratuity;

  const lowered = {
    policy: t("Most of it is leave, gratuity or bonus, which are paid later or depend on company policy", "ज़्यादातर हिस्सा छुट्टी, ग्रेच्युटी या बोनस है, जो बाद में मिलते हैं या कंपनी की नीति पर निर्भर हैं"),
    assets: t("Company assets not returned yet", "कंपनी का सामान अभी लौटाया नहीं"),
    notice: t("Notice not fully served", "नोटिस पूरा नहीं किया"),
  };

  if (requested && f?.advance.eligible) {
    const steps = [
      { done: true, icon: "check" as const, title: t("You asked for the advance", "आपने एडवांस माँगा"), body: rupees(f.advance.amount) },
      { done: false, icon: "shield" as const, title: t("SalarySe confirms your exit with HR", "SalarySe HR से आपकी विदाई की पुष्टि करता है"), body: t("Last working day and dues (mock)", "आखिरी दिन और बकाया (नमूना)") },
      { done: false, icon: "bank" as const, title: t("Money in your account", "पैसा आपके खाते में"), body: t("Usually within a working day of approval (mock)", "मंज़ूरी के एक कार्यदिवस में (नमूना)") },
      {
        done: false,
        icon: "swap" as const,
        title: t("Repaid from your settlement", "सेटलमेंट से वापसी"),
        body: t(`When your employer pays, due by ${day(f.wagesDueBy, lang)}. Nothing to pay from your pocket.`, `जब कंपनी भुगतान करे, ${day(f.wagesDueBy, lang)} तक देय। जेब से कुछ नहीं देना।`),
      },
    ];
    return (
      <div className="stack">
        <h1 className="greeting">{t("Leaving this job", "यह नौकरी छोड़ रहे हैं")}</h1>
        <div className="ticket">
          <div>
            <p className="eyebrow">{t("Settlement advance · mock", "सेटलमेंट एडवांस · नमूना")}</p>
            <p className="ticket-ref">FNF-3108</p>
          </div>
          <div className="ticket-save">
            <span className="muted small">{t("Advance", "एडवांस")}</span>
            <b className="lime">{rupees(f.advance.amount)}</b>
          </div>
        </div>
        <ol className="stepper">
          {steps.map((st, i) => (
            <li key={i} className={st.done ? "done" : i === 1 ? "current" : undefined}>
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
        <button type="button" className="secondary wide" onClick={() => setRequested(false)}>
          {t("Back to the settlement", "सेटलमेंट पर वापस")}
        </button>
      </div>
    );
  }

  return (
    <div className="stack leaving">
      <div>
        <h1 className="greeting">{t("Leaving this job", "यह नौकरी छोड़ रहे हैं")}</h1>
        <p className="muted small">
          {t(
            "Your full and final settlement, worked out from your payslip, and an advance on it so you aren't left waiting.",
            "आपका फ़ुल एंड फ़ाइनल सेटलमेंट, आपकी स्लिप से निकाला हुआ, और उस पर एडवांस ताकि इंतज़ार न करना पड़े।",
          )}
        </p>
      </div>

      <section className="card" aria-labelledby="lv-dates">
        <h2 id="lv-dates" className="section-title">
          {t("Your exit", "आपकी विदाई")}
        </h2>
        <p className="muted small">
          {persona.earnings.some((e) => e.key === "da")
            ? t(`From your payslip: pay ${rupees(monthlyGross)} a month, basic + DA ${rupees(monthlyBasicDa)}.`, `आपकी स्लिप से: हर महीने सैलरी ${rupees(monthlyGross)}, मूल वेतन + DA ${rupees(monthlyBasicDa)}।`)
            : t(`From your payslip: pay ${rupees(monthlyGross)} a month, basic ${rupees(monthlyBasicDa)}.`, `आपकी स्लिप से: हर महीने सैलरी ${rupees(monthlyGross)}, मूल वेतन ${rupees(monthlyBasicDa)}।`)}
        </p>
        <div className="field-row">
          <DateField label={t("Joined on", "जुड़ने की तारीख")} value={joined} onChange={setJoined} />
          <DateField label={t("Last working day", "आखिरी कार्यदिवस")} value={lastDay} onChange={setLastDay} />
        </div>
        <div className="field-row">
          <NumberField label={t("Notice period", "नोटिस अवधि")} value={noticeDays} onChange={setNoticeDays} suffix={t("days", "दिन")} />
          <NumberField label={t("Notice you'll serve", "आप कितना नोटिस देंगे")} value={servedDays} onChange={setServedDays} suffix={t("days", "दिन")} />
          <NumberField label={t("Leave left to encash", "बची छुट्टियाँ")} value={leaveDays} onChange={setLeaveDays} suffix={t("days", "दिन")} />
        </div>
        {servedDays < noticeDays && (
          <div className="field">
            <span className="field-label" id="lv-rec">{t("Short notice is recovered on", "कम नोटिस की कटौती किस पर")}</span>
            <div className="segmented small-seg" role="radiogroup" aria-labelledby="lv-rec">
              <button type="button" role="radio" aria-checked={recoveryOn === "gross"} onClick={() => setRecoveryOn("gross")}>
                {t("Gross pay", "ग्रॉस सैलरी")}
              </button>
              <button type="button" role="radio" aria-checked={recoveryOn === "basic"} onClick={() => setRecoveryOn("basic")}>
                {t("Basic pay", "मूल वेतन")}
              </button>
            </div>
          </div>
        )}
        <div className="field-row">
          <NumberField money label={t("Bonus promised in the settlement", "सेटलमेंट में वादा किया बोनस")} value={bonus} onChange={setBonus} />
          <NumberField money label={t("Bills still to be paid back", "बाकी बिलों का भुगतान")} value={bills} onChange={setBills} />
          <NumberField money label={t("Loan or advance to repay", "चुकाना बाकी लोन या एडवांस")} value={loans} onChange={setLoans} />
        </div>
        <div className="toggle-row">
          <label className="check-toggle">
            <input type="checkbox" checked={assetsReturned} onChange={(e) => setAssetsReturned(e.target.checked)} />
            <span>{t("Laptop and ID card returned", "लैपटॉप और आईडी कार्ड लौटा दिए")}</span>
          </label>
          <label className="check-toggle">
            <input type="checkbox" checked={fixedTerm} onChange={(e) => setFixedTerm(e.target.checked)} />
            <span>{t("Fixed-term contract", "फ़िक्स्ड-टर्म कॉन्ट्रैक्ट")}</span>
          </label>
        </div>
        {(!assetsReturned || assetRecovery > 0) && (
          <NumberField
            money
            label={t("What the company may recover for assets", "सामान के लिए कंपनी कितना काट सकती है")}
            value={assetRecovery}
            onChange={setAssetRecovery}
            hint={t("Its value or a damage charge, from your exit letter or policy", "उसकी कीमत या नुकसान का शुल्क, विदाई पत्र या नीति से")}
          />
        )}
        {!valid && <p className="red-text small">{t("Add the joining date and a last working day after it.", "जुड़ने की तारीख और उसके बाद का आखिरी दिन भरें।")}</p>}
      </section>

      {f && g && (
        <>
          <section className="card" aria-labelledby="lv-net">
            <p id="lv-net" className="eyebrow">
              {t("Your settlement, estimated", "आपका सेटलमेंट, अनुमान")}
            </p>
            <p className={`big-number${f.net < 0 ? " red-text" : ""}`}>
              <span ref={netRef}>{rupees(f.net)}</span>
            </p>
            {f.net < 0 && (
              <Notice colour="red" title={t(`You may owe your employer ${rupees(-f.net)}`, `आपको कंपनी को ${rupees(-f.net)} देने पड़ सकते हैं`)}>
                {t(
                  "Deductions are more than what's due to you. Serving more of the notice, or returning assets, brings this down.",
                  "कटौतियाँ आपके बकाया से ज़्यादा हैं। ज़्यादा नोटिस देने या सामान लौटाने से यह घटेगा।",
                )}
              </Notice>
            )}
            <div className="fnf-bars">
              {plus.map((l) => (
                <div key={l.key} className="fnf-bar">
                  <span className="fnf-label">
                    {LINE[l.key][lang]}
                    {l.key === "gratuity" ? (
                      <span className="fnf-tag">{t("by law, within 30 days", "कानूनन, 30 दिन में")}</span>
                    ) : (
                      l.kind === "policy" && <span className="fnf-tag">{t("policy", "नीति")}</span>
                    )}
                  </span>
                  <span className="fnf-track">
                    <i className={l.kind === "earned" ? "fnf-earned" : "fnf-policy"} style={fill(w(l.amount))} />
                  </span>
                  <b>+{rupees(l.amount)}</b>
                </div>
              ))}
              {minus.map((l) => (
                <div key={l.key} className="fnf-bar">
                  <span className="fnf-label">{LINE[l.key][lang]}</span>
                  <span className="fnf-track">
                    <i className="fnf-minus" style={fill(w(l.amount))} />
                  </span>
                  <b className="red-text">−{rupees(l.amount)}</b>
                </div>
              ))}
            </div>
            <ul className="fnf-notes muted small">
              <li>
                {t(
                  `Salary: ${f.daysWorkedInLastMonth} of ${f.daysInLastMonth} days in your last month.`,
                  `सैलरी: आखिरी महीने के ${f.daysInLastMonth} में से ${f.daysWorkedInLastMonth} दिन।`,
                )}
              </li>
              <li>{t(`Leave: ${leaveDays} days at basic ÷ 30. ${rupees(f.leaveTaxFree)} of it is tax-free.`, `छुट्टी: ${leaveDays} दिन, मूल वेतन ÷ 30 पर। इसमें ${rupees(f.leaveTaxFree)} टैक्स-फ़्री है।`)}</li>
              <li>
                {g.eligible ? (
                  <>
                    {t(
                      `Gratuity: ${g.serviceYears} years ${g.serviceDays} days of service, paid for ${g.yearsPaid} years at 15 days' wages (${rupees(g.wages)} ÷ 26) a year. Tax-free up to ₹20L.`,
                      `ग्रेच्युटी: ${g.serviceYears} साल ${g.serviceDays} दिन की सेवा, ${g.yearsPaid} साल के लिए, हर साल 15 दिन का वेतन (${rupees(g.wages)} ÷ 26)। ₹20L तक टैक्स-फ़्री।`,
                    )}
                    {g.halfRule && " "}
                    {g.halfRule && t("Basic is under half your pay, so half your pay counts as wages (labour codes).", "मूल वेतन सैलरी के आधे से कम है, इसलिए आधी सैलरी को वेतन माना गया (लेबर कोड)।")}
                  </>
                ) : (
                  t(
                      `No gratuity yet: ${g.serviceYears} years ${g.serviceDays} days of service. It needs 5 years (4 years and 240 days counts), or 1 year on a fixed-term contract.`,
                      `अभी ग्रेच्युटी नहीं: ${g.serviceYears} साल ${g.serviceDays} दिन की सेवा। इसके लिए 5 साल चाहिए (4 साल 240 दिन भी चलेगा), या फ़िक्स्ड-टर्म पर 1 साल।`,
                    )
                )}
              </li>
              {f.noticeShortDays > 0 && (
                <li>
                  {recoveryOn === "gross"
                    ? t(`Notice: ${f.noticeShortDays} days short, recovered on gross pay ÷ 30.`, `नोटिस: ${f.noticeShortDays} दिन कम, ग्रॉस सैलरी ÷ 30 पर कटौती।`)
                    : t(`Notice: ${f.noticeShortDays} days short, recovered on basic pay ÷ 30.`, `नोटिस: ${f.noticeShortDays} दिन कम, मूल वेतन ÷ 30 पर कटौती।`)}
                </li>
              )}
              <li>{t("Tax: on top of what you earned this year so far, new regime.", "टैक्स: इस साल की अब तक की कमाई के ऊपर, नई व्यवस्था में।")}</li>
              {g.amount > 0 && f.net < g.amount && (
                <li>
                  {t(
                    "Deductions here reach into your gratuity. By law, gratuity can be held back only for loss you caused to company property; a loan or notice recovery coming out of it usually needs your written agreement.",
                    "यहाँ कटौतियाँ आपकी ग्रेच्युटी तक पहुँच रही हैं। कानूनन ग्रेच्युटी सिर्फ़ कंपनी की संपत्ति के नुकसान के लिए रोकी जा सकती है; लोन या नोटिस की कटौती उससे करने के लिए आम तौर पर आपकी लिखित सहमति चाहिए।",
                  )}
                </li>
              )}
            </ul>
          </section>

          <section className="card lv-dates" aria-labelledby="lv-when">
            <h2 id="lv-when" className="section-title">
              {t("When it's due", "कब तक मिलना चाहिए")}
            </h2>
            <RuleLink id="fnf-timing" lang={lang} />
            <div className="lv-due">
              <div>
                <Icon name="calendar" size={20} />
                <span className="muted small">{t("Wages and dues", "वेतन और बकाया")}</span>
                <b>{day(f.wagesDueBy, lang)}</b>
              </div>
              {g.amount > 0 && (
                <div>
                  <Icon name="calendar" size={20} />
                  <span className="muted small">{t("Gratuity", "ग्रेच्युटी")}</span>
                  <b>{day(f.gratuityDueBy, lang)}</b>
                </div>
              )}
            </div>
            <p className="muted small">
              {t(
                "The Code on Wages (in force since 21 Nov 2025) says wages are due within 2 working days of leaving; gratuity within 30 days. Many companies still take 30 to 60 days.",
                "वेतन संहिता (21 नवंबर 2025 से लागू) के अनुसार नौकरी छोड़ने के 2 कार्यदिवस में वेतन देना होता है; ग्रेच्युटी 30 दिन में। कई कंपनियाँ फिर भी 30 से 60 दिन लगाती हैं।",
              )}
            </p>
          </section>

          <section className={f.advance.eligible ? "lime-card" : "card"} aria-labelledby="lv-adv">
            <div className={f.advance.eligible ? "lime-card-body" : undefined}>
              <p className="eyebrow">{t("SalarySe settlement advance", "SalarySe सेटलमेंट एडवांस")}</p>
              {f.advance.eligible ? (
                <>
                  <h2 id="lv-adv" className="step-title">
                    {t(`Get ${rupees(f.advance.amount)} now`, `अभी ${rupees(f.advance.amount)} पाएँ`)}
                  </h2>
                  <div className="adv-meter" role="img" aria-label={t(`${Math.round(f.advance.share * 100)}% of your settlement`, `सेटलमेंट का ${Math.round(f.advance.share * 100)}%`)}>
                    <span className="adv-fill" style={{ clipPath: `inset(0 ${100 - Math.min(1, f.advance.amount / Math.max(1, f.net)) * 100}% 0 0 round 7px)` }} />
                    <span className="adv-cap" style={{ left: "80%" }} />
                  </div>
                  <p className="small">
                    {f.advance.limitedBy === "limit"
                      ? t(
                          `Capped at ${rupees(f.advance.limit)}: two months' pay${f.advance.limit === ADVANCE_MAX ? ", up to ₹5 lakh" : ""}.`,
                          `${rupees(f.advance.limit)} तक सीमित: दो महीने की सैलरी${f.advance.limit === ADVANCE_MAX ? ", अधिकतम ₹5 लाख" : ""}।`,
                        )
                      : t(
                          `${Math.round(f.advance.share * 100)}% of your settlement. Never more than 80%, as the company's own deductions can make it smaller.`,
                          `आपके सेटलमेंट का ${Math.round(f.advance.share * 100)}%। 80% से ज़्यादा कभी नहीं, क्योंकि कंपनी की अपनी कटौतियाँ इसे घटा सकती हैं।`,
                        )}
                  </p>
                  {f.advance.lowered.length > 0 && (
                    <ul className="small adv-why">
                      {f.advance.lowered.map((k) => (
                        <li key={k}>{`−10%: ${lowered[k]}`}</li>
                      ))}
                    </ul>
                  )}
                  <p className="small">
                    {t(
                      "Repaid from your settlement when your employer pays it. Fees and any late charge are shown before you accept.",
                      "कंपनी जब सेटलमेंट दे, उसी से वापसी। फ़ीस और देर का कोई शुल्क मंज़ूरी से पहले दिखाया जाएगा।",
                    )}
                  </p>
                </>
              ) : (
                <>
                  <h2 id="lv-adv" className="step-title">
                    {t("No advance on this settlement", "इस सेटलमेंट पर एडवांस नहीं")}
                  </h2>
                  <p className="muted small">
                    {f.advance.why === "owes"
                      ? t("There's nothing due to you after deductions.", "कटौतियों के बाद आपका कुछ बकाया नहीं।")
                      : t("Advances start at ₹5,000; this settlement is too small.", "एडवांस ₹5,000 से शुरू होता है; यह सेटलमेंट बहुत छोटा है।")}
                  </p>
                </>
              )}
            </div>
            {f.advance.eligible && (
              <button type="button" className="lime-strip" onClick={() => setRequested(true)}>
                {t(`Ask for ${rupees(f.advance.amount)}`, `${rupees(f.advance.amount)} माँगें`)} <Icon name="next" />
              </button>
            )}
          </section>

          <p className="muted small">
            {t(
              "Estimates from your payslip and what you entered, on 2026-27 tax rules. Your exit letter and company policy decide the final numbers.",
              "आपकी स्लिप और भरी जानकारी से अनुमान, 2026-27 के टैक्स नियमों पर। आखिरी रकम आपका विदाई पत्र और कंपनी की नीति तय करती है।",
            )}
          </p>
        </>
      )}

      {onAsk && <AskAbout question={t("How is my full and final settlement worked out?", "मेरा फ़ुल एंड फ़ाइनल सेटलमेंट कैसे निकलता है?")} onAsk={onAsk} />}
    </div>
  );
}
