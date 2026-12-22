"use client";
import { useMemo, useState, type Dispatch, type SetStateAction } from "react";
import { rupees } from "@/lib/format";
import { passportFor, type Stint } from "@/lib/passport";
import type { Screen } from "@/lib/payday";
import type { PayslipRead } from "@/lib/payslip";
import type { Lang, Persona } from "@/lib/personas";
import { RULES } from "@/lib/tax";
import { marchOf, monthLabel, taxYearOf } from "@/lib/switch";
import { Icon } from "./Icon";
import { SWITCH_SAMPLE } from "./Switch";
import { AskAbout, Notice, pick } from "./ui";

const HI_MONTHS: Record<string, string> = {
  January: "जनवरी", February: "फ़रवरी", March: "मार्च", April: "अप्रैल", May: "मई", June: "जून",
  July: "जुलाई", August: "अगस्त", September: "सितंबर", October: "अक्टूबर", November: "नवंबर", December: "दिसंबर",
};
const hiMonth = (o: number) => {
  const [m, y] = monthLabel(o).split(" ");
  return `${HI_MONTHS[m] ?? m} ${y}`;
};
const pct = (r: number) => `${Math.round(r * 100)}%`;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

/** The slabs as a bar, with where the taxable pay so far sits. */
function SlabBar({ taxable }: { taxable: number }) {
  const top = 24_00_000;
  const at = Math.min(1, taxable / top);
  // Each slab's lower and upper edge, cut at the top of the bar.
  const bands = RULES.slabs.map(([upper, rate], i) => ({ lower: i === 0 ? 0 : Math.min(RULES.slabs[i - 1][0], top), upper: Math.min(upper, top), rate }));
  return (
    <div className="tp-slabs" aria-hidden="true">
      <div className="tp-slab-track">
        {bands
          .filter((b) => b.upper > b.lower)
          .map((b) => (
            <span key={b.lower} className="tp-slab" style={{ width: `${((b.upper - b.lower) / top) * 100}%` }}>
              <i style={{ width: `${Math.max(0, Math.min(1, (taxable - b.lower) / (b.upper - b.lower))) * 100}%` }} />
              <em>{pct(b.rate)}</em>
            </span>
          ))}
      </div>
      <span className="tp-marker" style={{ left: `${at * 100}%` }} />
      <span className="tp-rebate" style={{ left: `${(RULES.rebateIncomeLimit / top) * 100}%` }} />
    </div>
  );
}

function StintBlock({ s, lang, employer }: { s: Stint; lang: Lang; employer?: string }) {
  const t = pick(lang);
  const range = t(`${monthLabel(s.from)} to ${monthLabel(s.to)}`, `${hiMonth(s.from)} से ${hiMonth(s.to)}`);
  const title =
    s.kind === "previous"
      ? t(`Previous employer · ${range}`, `पिछला नियोक्ता · ${range}`)
      : t(`This employer · ${range}`, `यह नियोक्ता · ${range}`);
  const rows: [string, number][] = [
    [t("Salary paid", "दिया गया वेतन"), s.gross],
    [t("Standard deduction used", "इस्तेमाल हुई स्टैंडर्ड डिडक्शन"), s.stdDeduction],
    [t("Professional tax", "प्रोफ़ेशनल टैक्स"), s.pt],
    [t("PF (yours)", "PF (आपका)"), s.pf],
    ...(s.employerNps > 0 ? ([[t("Employer NPS", "नियोक्ता NPS"), s.employerNps]] as [string, number][]) : []),
  ];
  return (
    <div className="tp-stint">
      <p className="muted small">{title}</p>
      {employer && (
        <p className="tp-employer" translate="no">
          {employer}
        </p>
      )}
      <dl className="tp-rows">
        {rows.map(([label, n]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{rupees(n)}</dd>
          </div>
        ))}
        <div className="tp-tax">
          <dt>{t("Tax (TDS) cut", "कटा टैक्स (TDS)")}</dt>
          <dd>{rupees(s.tds)}</dd>
        </div>
      </dl>
      <p className="muted small">
        {s.fromNewSlip
          ? t(
              "As printed on your new payslip (the previous-employer figures it uses for your tax).",
              "जैसा आपकी नई स्लिप पर छपा है (पिछले नियोक्ता के आँकड़े, जिनसे आपका टैक्स तय होता है)।",
            )
          : s.estimated > 0
          ? t(
              `${s.slips} of ${s.months} months read from payslips; ${s.estimated} filled in from them.`,
              `${s.months} में से ${s.slips} महीने स्लिप से पढ़े; ${s.estimated} उन्हीं से अनुमानित।`,
            )
          : t(`All ${s.months} months read from payslips.`, `सभी ${s.months} महीने स्लिप से पढ़े।`)}
      </p>
    </div>
  );
}

export function Passport({
  persona,
  slips,
  lang,
  go,
  onAsk,
  oldSlips,
  setOldSlips,
  initial = {},
}: {
  persona: Persona;
  /** Every payslip in the library. */
  slips: PayslipRead[];
  lang: Lang;
  go?: (s: Screen) => void;
  onAsk?: (q: string, chipId?: string) => void;
  /** An earlier job's payslips, shared with the job-switch check. */
  oldSlips: PayslipRead[];
  setOldSlips: Dispatch<SetStateAction<PayslipRead[]>>;
  /** Where to start: for tests and the translation harvest. */
  initial?: { stage?: "passport" | "shared" | "stopped"; detail?: boolean; withEmployer?: boolean; employer?: string; email?: string };
}) {
  const t = pick(lang);
  const p = useMemo(() => passportFor(slips, persona.slip, oldSlips), [slips, persona.slip, oldSlips]);
  const [stage, setStage] = useState(initial.stage ?? "passport");
  const [detail, setDetail] = useState(initial.detail ?? false);
  const [withEmployer, setWithEmployer] = useState(initial.withEmployer ?? false);
  // The old employer's name: read from its payslips when they print it; the employee can change it.
  const [employerEdit, setEmployer] = useState<string | null>(initial.employer ?? null);
  const [email, setEmail] = useState(initial.email ?? "");
  const [emailError, setEmailError] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const heading = (
    <div>
      <h1 className="greeting">{t("Tax Passport", "टैक्स पासपोर्ट")}</h1>
      <p className="muted small">
        {t(
          "Your pay and tax this year, job by job, ready to hand to a new employer's HR so they cut the right tax from your first payslip.",
          "इस साल की आपकी सैलरी और टैक्स, हर नौकरी का अलग, नए नियोक्ता के HR को देने के लिए तैयार, ताकि पहली स्लिप से सही टैक्स कटे।",
        )}
      </p>
    </div>
  );

  if (!p)
    return (
      <div className="stack">
        {heading}
        <Notice colour="amber" title={t("We need the payslip's month", "स्लिप का महीना चाहिए")}>
          {t("This payslip doesn't show its month, so we can't place it in the tax year.", "इस स्लिप पर महीना नहीं है, इसलिए हम इसे टैक्स साल में नहीं रख सकते।")}
        </Notice>
      </div>
    );

  const prev = p.stints.find((s) => s.kind === "previous");
  const employer = employerEdit ?? prev?.employer ?? "";
  const name = persona.slip.name ?? "";
  const s = p.slab;
  const left = p.taxIfNoMore - p.total.tds;

  const add = async (files: File[]) => {
    if (!files.length) return;
    setError(null);
    setBusy(t("Reading…", "पढ़ रहे हैं…"));
    try {
      const { readFiles } = await import("@/lib/read-file");
      const read = await readFiles(files.slice(0, 24), (m) => setBusy(m[lang]));
      if (!read.slips.length) setError(read.notes[0] ?? t("Couldn't read these files.", "ये फ़ाइलें पढ़ी नहीं गईं।"));
      setOldSlips((u) => [...u, ...read.slips.map((x) => ({ ...x, file: x.file ?? files[0].name }))]);
    } catch {
      setError(t("Couldn't read these files. Try a PDF payslip.", "ये फ़ाइलें पढ़ी नहीं गईं। PDF स्लिप आज़माएँ।"));
    } finally {
      setBusy(null);
    }
  };
  const addSample = async () => {
    const blob = await fetch(`/samples/${SWITCH_SAMPLE.file}`).then((res) => res.blob());
    await add([new File([blob], SWITCH_SAMPLE.file, { type: "application/pdf" })]);
  };

  const hrLine = (() => {
    const hr = p.hr;
    if (p.switched && prev && hr) {
      const from = hr.monthsLeft > 0 ? monthLabel(p.asOf + 1) : null;
      if (hr.monthsLeft === 0)
        return t(
          `Add ${rupees(prev.gross)} as earlier income and give the ₹75,000 deduction once. No payroll months are left, so ${rupees(Math.max(0, hr.gap))} is paid as self-assessment tax before filing.`,
          `${rupees(prev.gross)} को पिछली आय में जोड़ें और ₹75,000 की छूट एक ही बार दें। पेरोल के महीने नहीं बचे, इसलिए ${rupees(Math.max(0, hr.gap))} रिटर्न से पहले सेल्फ़-असेसमेंट टैक्स के रूप में भरें।`,
        );
      if (hr.status === "on-track")
        return t(
          `Add ${rupees(prev.gross)} as earlier income and give the ₹75,000 deduction once. The tax cut now is about right: keep cutting ${rupees(hr.newMonthlyTds)} a month.`,
          `${rupees(prev.gross)} को पिछली आय में जोड़ें और ₹75,000 की छूट एक ही बार दें। अभी कटने वाला टैक्स लगभग सही है: हर महीने ${rupees(hr.newMonthlyTds)} काटते रहें।`,
        );
      return t(
        `Add ${rupees(prev.gross)} as earlier income, give the ₹75,000 deduction once, and cut ${rupees(hr.newMonthlyTds)} a month from ${from} to ${monthLabel(marchOf(taxYearOf(p.asOf)))}.`,
        `${rupees(prev.gross)} को पिछली आय में जोड़ें, ₹75,000 की छूट एक ही बार दें, और ${hiMonth(p.asOf + 1)} से ${hiMonth(marchOf(taxYearOf(p.asOf)))} तक हर महीने ${rupees(hr.newMonthlyTds)} काटें।`,
      );
    }
    return t(
      `When you change jobs, give this to the new HR on day one. They add ${rupees(p.total.gross)} as earlier income and skip the ₹75,000 deduction already used, so your tax is right from the first payslip.`,
      `नौकरी बदलें तो पहले दिन यह नए HR को दें। वे ${rupees(p.total.gross)} को पिछली आय में जोड़ेंगे और पहले से इस्तेमाल हुई ₹75,000 की छूट नहीं देंगे, ताकि पहली स्लिप से टैक्स सही रहे।`,
    );
  })();

  const doc = (
    <section className="tp-doc" aria-labelledby="tp-title">
      <p className="eyebrow lime">{t(`Tax Passport · ${p.taxYear}`, `टैक्स पासपोर्ट · ${p.taxYear}`)}</p>
      <h2 id="tp-title" className="tp-name">
        {name || t("Your payslips", "आपकी स्लिप")}
      </h2>
      <p className="muted small">
        {t(`Up to ${monthLabel(p.asOf)} · worked out from your payslips`, `${hiMonth(p.asOf)} तक · आपकी स्लिप से निकाला गया`)}
      </p>
      {p.stints.map((st) => (
        <StintBlock
          key={st.kind}
          s={st}
          lang={lang}
          employer={st.kind === "current" ? (st.employer ?? undefined) : withEmployer && employer.trim() ? employer.trim() : undefined}
        />
      ))}
      {p.stints.length > 1 && (
        <dl className="tp-rows tp-total">
          <div>
            <dt>{t("This year so far, both jobs", "इस साल अब तक, दोनों नौकरियाँ")}</dt>
            <dd>{rupees(p.total.gross)}</dd>
          </div>
          <div className="tp-tax">
            <dt>{t("Tax cut by both", "दोनों का काटा टैक्स")}</dt>
            <dd>{rupees(p.total.tds)}</dd>
          </div>
        </dl>
      )}

      <div className="tp-where">
        <p className="muted small">{t("Where you stand on the slabs", "स्लैब में आप कहाँ हैं")}</p>
        <SlabBar taxable={p.taxableSoFar} />
        <p>
          {s.underRebate
            ? t(
                `Taxable so far ${rupees(p.taxableSoFar)}: under the ₹12L tax-free line. Up to ${rupees(s.toRebateLine)} more stays tax-free.`,
                `अब तक कर-योग्य ${rupees(p.taxableSoFar)}: ₹12L की टैक्स-फ़्री सीमा से नीचे। ${rupees(s.toRebateLine)} और तक टैक्स-फ़्री रहेगा।`,
              )
            : s.nextRate === null
              ? t(`Taxable so far ${rupees(p.taxableSoFar)}: in the top ${pct(s.rate)} slab.`, `अब तक कर-योग्य ${rupees(p.taxableSoFar)}: सबसे ऊँचे ${pct(s.rate)} स्लैब में।`)
              : t(
                  `Taxable so far ${rupees(p.taxableSoFar)}: in the ${pct(s.rate)} slab, ${rupees(s.room)} before ${pct(s.nextRate)}.`,
                  `अब तक कर-योग्य ${rupees(p.taxableSoFar)}: ${pct(s.rate)} स्लैब में, ${pct(s.nextRate)} से ${rupees(s.room)} पहले।`,
                )}
        </p>
        <p className="muted small">
          {left > 0
            ? t(
                `If you earned nothing more this year, tax would be ${rupees(p.taxIfNoMore)}; ${rupees(p.total.tds)} is cut, so ${rupees(left)} is still to pay.`,
                `अगर इस साल और कुछ न कमाएँ, तो टैक्स ${rupees(p.taxIfNoMore)} होगा; ${rupees(p.total.tds)} कट चुका, ${rupees(left)} बाकी।`,
              )
            : left < 0
              ? t(
                  `If you earned nothing more this year, tax would be ${rupees(p.taxIfNoMore)}; ${rupees(p.total.tds)} is cut, so ${rupees(-left)} would come back when you file.`,
                  `अगर इस साल और कुछ न कमाएँ, तो टैक्स ${rupees(p.taxIfNoMore)} होगा; ${rupees(p.total.tds)} कट चुका, ${rupees(-left)} रिटर्न पर वापस।`,
                )
              : t(`If you earned nothing more this year, the tax cut so far is exactly right.`, `अगर इस साल और कुछ न कमाएँ, तो अब तक कटा टैक्स बिल्कुल सही है।`)}
        </p>
      </div>

      <div className="tp-hr">
        <p className="tp-hr-title">{t("For your new HR", "आपके नए HR के लिए")}</p>
        <p>{hrLine}</p>
      </div>
      <p className="muted small">
        {t("Covers what Form 122 (earlier 12B) asks for. Check code:", "फ़ॉर्म 122 (पहले 12B) में माँगी गई जानकारी। जाँच कोड:")}{" "}
        <b translate="no">{p.code}</b>
      </p>
    </section>
  );

  if (stage === "shared" || stage === "stopped") {
    const stopped = stage === "stopped";
    const steps = [
      { done: true, icon: "check" as const, title: t("You approved", "आपने मंज़ूर किया"), body: detail ? t("Totals and monthly payslips", "कुल रकम और हर महीने की स्लिप") : t("Totals only", "सिर्फ़ कुल रकम") },
      { done: true, icon: "send" as const, title: t("Link sent", "लिंक भेजा"), body: email },
      {
        done: false,
        icon: stopped ? ("trash" as const) : ("files" as const),
        title: stopped ? t("Sharing stopped", "शेयर करना बंद") : t("Waiting for HR to open it", "HR के खोलने का इंतज़ार"),
        body: stopped ? t("The link no longer opens", "लिंक अब नहीं खुलता") : t("You'll see when it's opened (mock)", "खुलने पर आपको दिखेगा (नमूना)"),
      },
    ];
    return (
      <div className="stack">
        {heading}
        <div className="ticket">
          <div>
            <p className="eyebrow">{t("Tax Passport shared · mock", "टैक्स पासपोर्ट शेयर हुआ · नमूना")}</p>
            <p className="ticket-ref" translate="no">
              {p.code}
            </p>
          </div>
          <div className="ticket-save">
            <span className="muted small">{stopped ? t("Link", "लिंक") : t("Link works for", "लिंक चलेगा")}</span>
            <b className="lime">{stopped ? t("Stopped", "बंद") : t("30 days", "30 दिन")}</b>
          </div>
        </div>
        <ol className="stepper">
          {steps.map((st, i) => (
            <li key={i} className={st.done ? "done" : "current"}>
              <span className="stepper-dot" aria-hidden="true">
                <Icon name={st.icon} size={16} />
              </span>
              <div>
                <p className="stepper-title">{st.title}</p>
                <p className="muted small" translate={st.icon === "send" ? "no" : undefined}>
                  {st.body}
                </p>
              </div>
            </li>
          ))}
        </ol>
        {!stopped && (
          <button type="button" className="secondary wide" onClick={() => setStage("stopped")}>
            {t("Stop sharing", "शेयर करना बंद करें")}
          </button>
        )}
        <button type="button" className="secondary wide" onClick={() => setStage("passport")}>
          {t("Back to my Tax Passport", "मेरे टैक्स पासपोर्ट पर वापस")}
        </button>
      </div>
    );
  }

  return (
    <div className="stack passport">
      {heading}

      {p.switched && !prev && (
        <section className="card">
          <Notice colour="amber" title={t(`You joined in ${monthLabel(p.joined!)}`, `आप ${hiMonth(p.joined!)} में जुड़े`)}>
            {t(
              "Add your old job's payslips from this tax year, so the passport shows what it paid and the tax it cut.",
              "इस टैक्स साल की पुरानी नौकरी की स्लिप जोड़ें, ताकि पासपोर्ट में उसकी सैलरी और कटा टैक्स दिखे।",
            )}
          </Notice>
          <label className={`upload-button wide${busy ? " busy" : ""}`}>
            <input type="file" accept=".pdf,.doc,.docx,image/*" multiple hidden onChange={(e) => add([...(e.target.files ?? [])])} disabled={!!busy} />
            <Icon name="upload" size={18} />
            {busy ?? t("Upload old job's payslips", "पुरानी नौकरी की स्लिप अपलोड करें")}
          </label>
          {name === SWITCH_SAMPLE.person && !busy && (
            <button type="button" className="link-button" onClick={addSample}>
              {t("Use the sample: Karan's old job, April to September", "नमूना लें: करण की पुरानी नौकरी, अप्रैल से सितंबर")}
            </button>
          )}
          {error && <p className="red-text small">{error}</p>}
        </section>
      )}

      {doc}

      <section className="card" aria-labelledby="tp-share">
        <h2 id="tp-share" className="section-title">
          {t("Share it with your new HR", "इसे अपने नए HR से शेयर करें")}
        </h2>
        <p className="muted small">{t("You choose what goes. Nothing is shared without your yes.", "क्या जाएगा, आप चुनते हैं। आपकी हाँ के बिना कुछ शेयर नहीं होता।")}</p>
        <ul className="tp-consent">
          <li>
            <Icon name="check" size={16} />
            {t("Totals: pay, deductions, tax cut and slab position (always included)", "कुल: सैलरी, कटौतियाँ, कटा टैक्स और स्लैब (हमेशा शामिल)")}
          </li>
        </ul>
        <div className="toggle-row">
          <label className="check-toggle">
            <input type="checkbox" checked={detail} onChange={(e) => setDetail(e.target.checked)} />
            <span>{t("Attach each month's payslip", "हर महीने की स्लिप साथ भेजें")}</span>
          </label>
          {prev && (
            <label className="check-toggle">
              <input type="checkbox" checked={withEmployer} onChange={(e) => setWithEmployer(e.target.checked)} />
              <span>{t("Show the old employer's name", "पुराने नियोक्ता का नाम दिखाएँ")}</span>
            </label>
          )}
        </div>
        {prev && withEmployer && (
          <label className="field">
            <span className="field-label">{t("Old employer's name", "पुराने नियोक्ता का नाम")}</span>
            <input className="text-input" value={employer} onChange={(e) => setEmployer(e.target.value)} maxLength={80} autoComplete="organization" />
          </label>
        )}
        <label className="field">
          <span className="field-label">{t("New HR's email", "नए HR का ईमेल")}</span>
          <input
            className="text-input"
            type="email"
            inputMode="email"
            autoComplete="off"
            placeholder="hr@company.com"
            value={email}
            aria-invalid={emailError}
            aria-describedby={emailError ? "tp-email-error" : undefined}
            onChange={(e) => {
              setEmail(e.target.value);
              setEmailError(false);
            }}
          />
          {emailError && (
            <span id="tp-email-error" className="red-text small">
              {t("Enter an email address, like hr@company.com", "ईमेल पता लिखें, जैसे hr@company.com")}
            </span>
          )}
        </label>
        <p className="muted small">
          {t(
            "The link works for 30 days and you can stop it any time. It's used only to set your tax this year (DPDP Act). PAN and bank details are never kept.",
            "लिंक 30 दिन चलता है और आप कभी भी बंद कर सकते हैं। इसका इस्तेमाल सिर्फ़ इस साल का टैक्स तय करने में होता है (DPDP कानून)। PAN और बैंक जानकारी कभी नहीं रखी जाती।",
          )}
        </p>
        <div className="button-row">
          <button
            type="button"
            className="primary"
            onClick={() => {
              if (!EMAIL.test(email.trim())) {
                setEmailError(true);
                return;
              }
              setStage("shared");
            }}
          >
            {t("Share Tax Passport", "टैक्स पासपोर्ट शेयर करें")}
          </button>
          <button type="button" className="secondary" onClick={() => window.print()}>
            {t("Download PDF", "PDF डाउनलोड करें")}
          </button>
        </div>
        <p className="muted small">{t("Mock: nothing is sent to a real HR team in this demo.", "नमूना: इस डेमो में किसी असली HR टीम को कुछ नहीं भेजा जाता।")}</p>
      </section>

      {p.switched && go && (
        <button type="button" className="secondary wide" onClick={() => go("switch")}>
          {t("See the full job-switch check", "नौकरी बदलने की पूरी जाँच देखें")}
        </button>
      )}
      {onAsk && <AskAbout question={t("What is Form 122 (earlier 12B) and do I need it?", "फ़ॉर्म 122 (पहले 12B) क्या है और क्या मुझे इसकी ज़रूरत है?")} onAsk={onAsk} />}
    </div>
  );
}
