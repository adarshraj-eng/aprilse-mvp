"use client";
import { useId, useMemo, useState } from "react";
import { lakhs, rupees } from "@/lib/format";
import type { Lang, Persona } from "@/lib/personas";
import { NO_ANSWERS, OLD_RULES, compareRegimes, regimeInputs, type RegimeAnswers, type RegimeComparison } from "@/lib/regime";
import { ZERO_TAX_GROSS } from "@/lib/tax";
import { Icon } from "./Icon";
import { fill } from "./motion";
import { AskAbout, Notice, RuleLink, Row, pick } from "./ui";

/** A rupee amount typed by the person; anything that isn't a digit is ignored. */
function MoneyField({
  label,
  hint,
  value,
  onChange,
}: {
  label: string;
  hint?: string;
  value: number;
  onChange: (n: number) => void;
}) {
  const id = useId();
  return (
    <div className="money-field">
      <label htmlFor={id}>{label}</label>
      <div className="money-input">
        <span aria-hidden="true">₹</span>
        <input
          id={id}
          inputMode="numeric"
          autoComplete="off"
          value={value ? value.toLocaleString("en-IN") : ""}
          placeholder="0"
          aria-describedby={hint ? `${id}-hint` : undefined}
          onChange={(e) => onChange(Math.min(1_00_00_000, Number(e.target.value.replace(/\D/g, "")) || 0))}
        />
      </div>
      {hint && (
        <p id={`${id}-hint`} className="row-note">
          {hint}
        </p>
      )}
    </div>
  );
}

/** The two regimes side by side: tax a year, money in hand a month, and what the person has to do. */
function Duel({ c, persona, lang }: { c: RegimeComparison; persona: Persona; lang: Lang }) {
  const t = pick(lang);
  const dedMonthly = persona.deductions.reduce((s, d) => s + Math.max(0, d.amount), 0);
  const inHand = (tax: number) => Math.round(c.salary / 12 - dedMonthly - tax / 12);
  const max = Math.max(1, c.newTax, c.old.total);
  const winner = c.better === "old" ? "old" : c.better === "new" || c.newTax === 0 ? "new" : null;
  const sides = [
    {
      key: "new" as const,
      name: t("New regime", "नई व्यवस्था"),
      tax: c.newTax,
      deductions: Math.min(75_000, c.salary),
      todo: [
        t("Nothing to submit: No proofs needed", "कुछ जमा नहीं करना: कोई सबूत नहीं"),
        t("₹75,000 standard deduction, counted for you", "₹75,000 स्टैंडर्ड डिडक्शन, अपने आप"),
        t("Tax-free up to ₹12.75L salary", "₹12.75L सैलरी तक टैक्स नहीं"),
      ],
    },
    {
      key: "old" as const,
      name: t("Old regime", "पुरानी व्यवस्था"),
      tax: c.old.total,
      deductions: c.old.deductions,
      todo: [
        t("Tell your employer at the start of the year", "साल की शुरुआत में कंपनी को बताएँ"),
        t("Submit rent receipts and investment proofs", "किराए की रसीदें और निवेश के सबूत दें"),
        t("Counts HRA, 80C, health cover, home loan, NPS", "HRA, 80C, स्वास्थ्य बीमा, होम लोन, NPS गिने जाते हैं"),
      ],
    },
  ];
  return (
    <div className="duel" role="group" aria-label={t("New regime compared with old regime", "नई और पुरानी व्यवस्था की तुलना")}>
      {sides.map((x) => (
        <div key={x.key} className={`duel-side${winner === x.key ? " win" : ""}`}>
          <div className="duel-top">
            <p className="duel-name">{x.name}</p>
            {winner === x.key && <span className="duel-badge">{c.better === "same" ? t("Same", "बराबर") : t("Costs less", "कम टैक्स")}</span>}
          </div>
          <p className="duel-label">{t("Tax a year", "साल का टैक्स")}</p>
          <p className="duel-tax">{rupees(x.tax)}</p>
          <span className="duel-track" aria-hidden="true">
            <i style={fill(Math.max(2, (x.tax / max) * 100))} />
          </span>
          <div className="duel-facts">
            <span>
              {t("In hand a month", "हर महीने हाथ में")}
              <b>{rupees(inHand(x.tax))}</b>
            </span>
            <span>
              {t("Deductions counted", "गिनी गई छूट")}
              <b>{rupees(x.deductions)}</b>
            </span>
          </div>
          <ul className="duel-todo">
            {x.todo.map((d) => (
              <li key={d}>
                <Icon name="check" size={14} />
                {d}
              </li>
            ))}
          </ul>
        </div>
      ))}
    </div>
  );
}

/**
 * Old or new regime: which costs less tax on this salary. From the payslip alone it gives the
 * break-even (the deductions the old regime needs to win); with rent and savings added it gives both
 * taxes side by side and a verdict. Estimates for 2026-27; a CA should confirm.
 */
export function Regime({ persona, lang }: { persona: Persona; lang: Lang }) {
  const t = pick(lang);
  const [a, setA] = useState<RegimeAnswers>(NO_ANSWERS);
  const [working, setWorking] = useState(false);
  const c = useMemo(() => compareRegimes(persona, a), [persona, a]);
  const pf = regimeInputs(persona).employeePf;
  const set = (k: keyof RegimeAnswers) => (v: number | boolean) => setA((x) => ({ ...x, [k]: v }));
  const workingId = useId();
  const onOld = persona.regime === "old";
  const added = a.rentMonthly + a.other80C + a.health + a.homeLoanInterest + a.ownNps > 0;

  const head = (
    <div>
      <h1 id="regime-title" className="greeting">
        {t("Old or new regime", "पुरानी या नई व्यवस्था")}
      </h1>
      <p className="muted small">
        {t(
          `Which one costs you less tax on ${lakhs(c.salary)} a year. Estimates for 2026-27; a CA should confirm before you choose.`,
          `${lakhs(c.salary)} सालाना पर किसमें कम टैक्स लगेगा। 2026-27 के अनुमान; चुनने से पहले CA से पुष्टि कराएँ।`,
        )}
      </p>
      <RuleLink id="new-regime-default" lang={lang} />
    </div>
  );

  // Up to ₹12.75 lakh the new regime is ₹0, so there's nothing to compare.
  if (c.salary <= ZERO_TAX_GROSS)
    return (
      <section id="regime" className="card stack" aria-labelledby="regime-title">
        {head}
        <Notice colour="green" title={t("New regime: ₹0 tax", "नई व्यवस्था: ₹0 टैक्स")}>
          {onOld && t("Your payslip says you're on the old regime. ", "आपकी स्लिप के अनुसार आप पुरानी व्यवस्था में हैं। ")}
          {t(
            `On ${lakhs(c.salary)}, the new regime's tax is ₹0, and the old regime can't go lower. Up to ${lakhs(ZERO_TAX_GROSS)} the new regime always wins.`,
            `${lakhs(c.salary)} पर नई व्यवस्था में टैक्स ₹0 है, और पुरानी व्यवस्था इससे कम नहीं हो सकती। ${lakhs(ZERO_TAX_GROSS)} तक नई व्यवस्था हमेशा बेहतर है।`,
          )}
        </Notice>
        <Duel c={c} persona={persona} lang={lang} />
      </section>
    );

  const verdict =
    c.better === "old"
      ? {
          title: t(`Old regime saves you ${rupees(c.saving)} a year`, `पुरानी व्यवस्था में साल के ${rupees(c.saving)} बचेंगे`),
          body: t(
            "With what you've added, the old regime costs less. Tell your employer at the start of the year and keep proof: rent receipts, investment and insurance statements.",
            "आपकी दी जानकारी के साथ पुरानी व्यवस्था सस्ती है। साल की शुरुआत में कंपनी को बताएँ और सबूत रखें: किराए की रसीदें, निवेश और बीमा के कागज़।",
          ),
        }
      : c.better === "same"
        ? {
            title: t("Both cost about the same", "दोनों में लगभग बराबर"),
            body: t("The new regime needs no proofs, so it's the simpler choice.", "नई व्यवस्था में कोई सबूत नहीं चाहिए, इसलिए वह आसान है।"),
          }
        : !added
          ? {
              // With only the payslip, the old regime has almost no deductions, so a saving figure would overstate it.
              title: t(`New regime wins, unless your deductions pass ${rupees(c.breakEven)}`, `नई व्यवस्था बेहतर, जब तक आपकी छूट ${rupees(c.breakEven)} से ज़्यादा न हो`),
              body: t(
                `Your payslip shows ${rupees(c.old.deductions)} of old-regime deductions. Add your rent and savings below to compare properly.`,
                `आपकी स्लिप में पुरानी व्यवस्था की ${rupees(c.old.deductions)} की छूट दिखती है। ठीक से तुलना के लिए नीचे अपना किराया और बचत जोड़ें।`,
              ),
            }
          : {
            title: t(`New regime saves you ${rupees(c.saving)} a year`, `नई व्यवस्था में साल के ${rupees(c.saving)} बचेंगे`),
            body: t(
              `The old regime only wins if your deductions pass ${rupees(c.breakEven)}. You have ${rupees(c.old.deductions)} so far, ${rupees(c.shortBy)} short.`,
              `पुरानी व्यवस्था तभी बेहतर है जब आपकी छूट ${rupees(c.breakEven)} से ज़्यादा हो। अभी आपकी छूट ${rupees(c.old.deductions)} है, ${rupees(c.shortBy)} कम।`,
            ),
          };
  const counted = Math.min(1, c.old.deductions / Math.max(1, c.breakEven));

  return (
    <section id="regime" className="card stack" aria-labelledby="regime-title">
      {head}

      <Notice colour={c.better === "old" ? "green" : c.better === "same" ? "amber" : "green"} title={verdict.title}>
        {onOld && t("Your payslip says you're on the old regime. ", "आपकी स्लिप के अनुसार आप पुरानी व्यवस्था में हैं। ")}
        {verdict.body}
      </Notice>

      <Duel c={c} persona={persona} lang={lang} />

      <div className="regime-meter">
        <div className="regime-meter-head small">
          <span>{t("Your old-regime deductions", "पुरानी व्यवस्था में आपकी छूट")}</span>
          <span className="muted">
            {rupees(c.old.deductions)} / {rupees(c.breakEven)}
          </span>
        </div>
        <div
          className="bucket-bar"
          role="progressbar"
          aria-label={t("Old-regime deductions against what it needs to win", "पुरानी व्यवस्था की छूट, जीतने के लिए ज़रूरी रकम के मुकाबले")}
          aria-valuemin={0}
          aria-valuemax={c.breakEven}
          aria-valuenow={Math.min(c.old.deductions, c.breakEven)}
        >
          <span style={fill(counted * 100)} />
        </div>
        <p className="row-note">
          {t(
            `From your payslip: ${rupees(c.fromPayslip)} (₹50,000 standard deduction, PF and professional tax). Add what your payslip can't show:`,
            `आपकी स्लिप से: ${rupees(c.fromPayslip)} (₹50,000 स्टैंडर्ड डिडक्शन, PF और प्रोफेशनल टैक्स)। जो स्लिप में नहीं दिखता, वह जोड़ें:`,
          )}
        </p>
      </div>

      <details className="regime-more" open={onOld}>
        <summary>{t("Add your rent and savings to compare properly", "ठीक से तुलना के लिए किराया और बचत जोड़ें")}</summary>
      <div className="regime-form">
        <MoneyField label={t("Rent you pay a month", "हर महीने का किराया")} value={a.rentMonthly} onChange={set("rentMonthly")} />
        <div className="money-field">
          <span id="regime-city">{t("Where you rent", "आप कहाँ किराए पर रहते हैं")}</span>
          <div className="segmented" role="group" aria-labelledby="regime-city">
            <button type="button" aria-pressed={a.metro} onClick={() => set("metro")(true)}>
              {t("One of 8 big cities", "8 बड़े शहरों में से एक")}
            </button>
            <button type="button" aria-pressed={!a.metro} onClick={() => set("metro")(false)}>
              {t("Another city", "कोई और शहर")}
            </button>
          </div>
          <span className="row-note">
            {t(
              "Delhi, Mumbai, Kolkata, Chennai, Bengaluru, Hyderabad, Pune or Ahmedabad: up to 50% of basic. Elsewhere 40%.",
              "दिल्ली, मुंबई, कोलकाता, चेन्नई, बेंगलुरु, हैदराबाद, पुणे या अहमदाबाद: मूल वेतन के 50% तक। बाकी जगह 40%।",
            )}
          </span>
        </div>
        <MoneyField
          label={t("Other 80C savings a year", "साल की बाकी 80C बचत")}
          hint={t(
            `PPF, ELSS, life insurance, children's tuition, home-loan principal. Your PF of ${rupees(pf)} already counts; the limit is ${rupees(OLD_RULES.cap80C)} in all.`,
            `PPF, ELSS, जीवन बीमा, बच्चों की ट्यूशन फ़ीस, होम लोन का मूलधन। आपका ${rupees(pf)} PF पहले से गिना है; कुल सीमा ${rupees(OLD_RULES.cap80C)}।`,
          )}
          value={a.other80C}
          onChange={set("other80C")}
        />
        <MoneyField
          label={t("Health insurance premium a year", "साल का स्वास्थ्य बीमा प्रीमियम")}
          hint={t(`For you and your family; up to ${rupees(OLD_RULES.capHealth)} counts.`, `आपके और परिवार के लिए; ${rupees(OLD_RULES.capHealth)} तक गिना जाता है।`)}
          value={a.health}
          onChange={set("health")}
        />
        <MoneyField
          label={t("Parents' health insurance a year", "माता-पिता का सालाना स्वास्थ्य बीमा")}
          hint={t(
            `Up to ${rupees(OLD_RULES.capHealthParents)} counts, or ${rupees(OLD_RULES.capHealthSenior)} if a parent is 60 or older.`,
            `${rupees(OLD_RULES.capHealthParents)} तक, या माता-पिता में कोई 60 या उससे बड़ा हो तो ${rupees(OLD_RULES.capHealthSenior)} तक।`,
          )}
          value={a.healthParents}
          onChange={set("healthParents")}
        />
        {a.healthParents > 0 && (
          <label className="pdf-lock-show">
            <input type="checkbox" checked={a.parents60} onChange={(e) => set("parents60")(e.target.checked)} />
            {t("A parent is 60 or older", "माता-पिता में कोई 60 या उससे बड़ा है")}
          </label>
        )}
        <MoneyField
          label={t("Home-loan interest a year", "साल का होम लोन ब्याज")}
          hint={t(`For a home you live in; up to ${rupees(OLD_RULES.capHomeLoan)} counts.`, `जिस घर में आप रहते हैं; ${rupees(OLD_RULES.capHomeLoan)} तक गिना जाता है।`)}
          value={a.homeLoanInterest}
          onChange={set("homeLoanInterest")}
        />
        <MoneyField
          label={t("Your own NPS a year", "साल का आपका अपना NPS")}
          hint={t(`On top of 80C; up to ${rupees(OLD_RULES.capOwnNps)} counts.`, `80C के ऊपर; ${rupees(OLD_RULES.capOwnNps)} तक गिना जाता है।`)}
          value={a.ownNps}
          onChange={set("ownNps")}
        />
      </div>

      </details>

      <div className="working">
        <button type="button" className="link-button" aria-expanded={working} aria-controls={workingId} onClick={() => setWorking(!working)}>
          {working ? t("Hide the old-regime working", "पुरानी व्यवस्था का हिसाब छिपाएँ") : t("Show the old-regime working", "पुरानी व्यवस्था का हिसाब देखें")}
        </button>
        {working && (
          <div id={workingId} className="working-body">
            {c.old.lines.map((l, i) => (
              <Row
                key={i}
                label={l.label[lang]}
                amount={Math.abs(l.amount)}
                sign={l.amount < 0 ? "-" : undefined}
                strong={i === c.old.lines.length - 1 || l.label.en === "Taxable income"}
              />
            ))}
            <p className="row-note">
              {t(
                "Rules engine, old tax regime 2026-27, for people under 60. Our estimate; a CA should confirm.",
                "रूल्स इंजन, पुरानी टैक्स व्यवस्था 2026-27, 60 साल से कम उम्र के लिए। यह हमारा अनुमान है; CA से पुष्टि कराएँ।",
              )}
            </p>
          </div>
        )}
      </div>

      <p className="muted small">
        {t(
          "You tell your employer which regime to use at the start of the year; you can still pick either one when you file your return. Nothing you type here leaves your phone.",
          "साल की शुरुआत में कंपनी को बताएँ कि कौन सी व्यवस्था लें; रिटर्न भरते समय भी आप कोई भी चुन सकते हैं। यहाँ लिखी कोई जानकारी आपके फ़ोन से बाहर नहीं जाती।",
        )}
      </p>
    </section>
  );
}

/** Save > Old or new: the comparison on a screen of its own. */
export function RegimeScreen({ persona, lang, onAsk }: { persona: Persona; lang: Lang; onAsk: (q: string, chipId?: string) => void }) {
  const t = pick(lang);
  return (
    <div className="stack">
      <Regime persona={persona} lang={lang} />
      <AskAbout question={t("Which tax regime is better for me?", "मेरे लिए कौन सी टैक्स व्यवस्था बेहतर है?")} chipId="old-regime" onAsk={onAsk} />
    </div>
  );
}
