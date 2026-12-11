"use client";
import { useId, useMemo, useState, type Dispatch, type SetStateAction } from "react";
import { rupees } from "@/lib/format";
import type { Screen } from "@/lib/payday";
import { monthOrder, type PayslipRead } from "@/lib/payslip";
import type { Lang, Persona } from "@/lib/personas";
import {
  aprilOf,
  jobYear,
  joinedThisYear,
  marchOf,
  monthLabel,
  monthPayOf,
  monthsBetween,
  sortOldSlips,
  switchCheck,
  taxYearLabel,
  taxYearOf,
  type Skipped,
} from "@/lib/switch";
import type { SentRequest } from "./Home";
import { Icon } from "./Icon";
import { useCountUp } from "./motion";
import { AskAbout, Notice, Working, pick } from "./ui";

const HI_MONTHS: Record<string, string> = {
  January: "जनवरी", February: "फ़रवरी", March: "मार्च", April: "अप्रैल", May: "मई", June: "जून",
  July: "जुलाई", August: "अगस्त", September: "सितंबर", October: "अक्टूबर", November: "नवंबर", December: "दिसंबर",
};
const short = (o: number) => monthLabel(o).slice(0, 3);
const monthHi = (o: number) => `${HI_MONTHS[monthLabel(o).split(" ")[0]]} ${Math.floor(o / 12)}`;

/** The sample old-job payslips that go with the sample new-job payslip. */
export const SWITCH_SAMPLE = { person: "Karan Bhatia", file: "karan-old-job.pdf" };

/** A banner for screens that open first: shown when the payslip's joining date falls this tax year. */
export function SwitchBanner({ persona, lang, go }: { persona: Persona; lang: Lang; go: (s: Screen) => void }) {
  const t = pick(lang);
  const joined = joinedThisYear(persona.slip);
  if (joined === null) return null;
  return (
    <button type="button" className="life-banner" onClick={() => go("switch")}>
      <span className="life-banner-icon" aria-hidden="true">
        <Icon name="briefcase" size={22} />
      </span>
      <span>
        <b>{t(`You joined in ${monthLabel(joined)}`, `आप ${monthHi(joined)} में जुड़े`)}</b>
        <span className="small">
          {t(
            "Worked somewhere else earlier this year? Both jobs may have cut too little tax. Check in a minute.",
            "इस साल पहले कहीं और काम किया? हो सकता है दोनों नौकरियों ने कम टैक्स काटा हो। एक मिनट में जाँचें।",
          )}
        </span>
      </span>
      <Icon name="next" />
    </button>
  );
}

/** Two buttons for life changes: changed jobs this year, or leaving this job. */
export function LifeCard({ lang, go }: { lang: Lang; go: (s: Screen) => void }) {
  const t = pick(lang);
  return (
    <section className="card" aria-labelledby="life-title">
      <h2 id="life-title" className="section-title">
        {t("Changing jobs?", "नौकरी बदल रहे हैं?")}
      </h2>
      <div className="life-tiles">
        <button type="button" onClick={() => go("switch")}>
          <span className="tile">
            <Icon name="briefcase" size={22} />
          </span>
          <span>
            <b>{t("Changed jobs this year", "इस साल नौकरी बदली")}</b>
            <span className="muted small">{t("Check the tax both jobs cut", "दोनों नौकरियों का कटा टैक्स जाँचें")}</span>
          </span>
        </button>
        <button type="button" onClick={() => go("leaving")}>
          <span className="tile">
            <Icon name="exit" size={22} />
          </span>
          <span>
            <b>{t("Leaving this job", "यह नौकरी छोड़ रहे हैं")}</b>
            <span className="muted small">{t("Your final settlement, and an advance on it", "आपका फ़ाइनल सेटलमेंट, और उस पर एडवांस")}</span>
          </span>
        </button>
      </div>
    </section>
  );
}

function MonthSelect({ label, value, options, onChange, lang }: { label: string; value: number; options: number[]; onChange: (n: number) => void; lang: Lang }) {
  const id = useId();
  return (
    <label className="field" htmlFor={id}>
      <span className="field-label">{label}</span>
      <select id={id} value={value} onChange={(e) => onChange(Number(e.target.value))}>
        {options.map((o) => (
          <option key={o} value={o}>
            {lang === "hi" ? monthHi(o) : monthLabel(o)}
          </option>
        ))}
      </select>
    </label>
  );
}

function MoneyField({ label, value, onChange, hint }: { label: string; value: number | null; onChange: (n: number | null) => void; hint?: string }) {
  const id = useId();
  return (
    <label className="field" htmlFor={id}>
      <span className="field-label">{label}</span>
      <span className="money-input">
        <span aria-hidden="true">₹</span>
        <input
          id={id}
          inputMode="numeric"
          value={value === null ? "" : value.toLocaleString("en-IN")}
          placeholder="0"
          onChange={(e) => {
            const digits = e.target.value.replace(/[^\d]/g, "").slice(0, 9);
            onChange(digits ? Number(digits) : null);
          }}
        />
      </span>
      {hint && <span className="muted small">{hint}</span>}
    </label>
  );
}

const SKIP_WHY: Record<Skipped["why"], { en: string; hi: string }> = {
  "no-month": { en: "month not found on the slip", hi: "स्लिप पर महीना नहीं मिला" },
  "other-year": { en: "from another tax year", hi: "दूसरे टैक्स साल की" },
  outside: { en: "outside your months at the old job", hi: "पुरानी नौकरी के महीनों से बाहर" },
  repeat: { en: "same month twice", hi: "एक ही महीना दो बार" },
  "other-person": { en: "someone else's payslip", hi: "किसी और की स्लिप" },
};

export function Switch({
  persona,
  slips,
  lang,
  onSent,
  onAsk,
  initial = {},
  shared,
}: {
  /** An earlier job's uploaded payslips, kept by the app so the Tax Passport sees them too. */
  shared?: [PayslipRead[], Dispatch<SetStateAction<PayslipRead[]>>];
  /** Where to start: for tests and the translation harvest. */
  initial?: { stage?: "check" | "review" | "sent"; mode?: "slips" | "typed"; typed?: { gross: number; tds: number }; joined?: number };
  persona: Persona;
  /** Every payslip in the library: this person's other months are used for both jobs. */
  slips: PayslipRead[];
  lang: Lang;
  onSent?: (r: SentRequest) => void;
  onAsk?: (q: string, chipId?: string) => void;
}) {
  const t = pick(lang);
  const current = monthPayOf(persona.slip);
  const at = current?.order ?? null;
  const start = at === null ? null : taxYearOf(at);

  // Same person, same tax year, other months: from the library.
  const who = (s: PayslipRead) => (s.name ?? "").toLowerCase().trim();
  const mine = useMemo(
    () => slips.filter((s) => s !== persona.slip && who(s) === who(persona.slip) && monthOrder(s.month) !== null && start !== null && taxYearOf(monthOrder(s.month)!) === start),
    [slips, persona.slip, start],
  );
  const firstInLibrary = mine.map((s) => monthOrder(s.month)!).concat(at ?? []).sort((a, b) => a - b)[0];
  const guess = joinedThisYear(persona.slip) ?? (at !== null && firstInLibrary !== undefined && firstInLibrary > aprilOf(start!) ? firstInLibrary : at);

  const [joined, setJoined] = useState<number>(initial.joined ?? guess ?? 0);
  const [firstOld, setFirstOld] = useState<number>(start === null ? 0 : aprilOf(start));
  const [lastOld, setLastOld] = useState<number>((initial.joined ?? guess ?? 1) - 1);
  const [ownUploaded, setOwnUploaded] = useState<PayslipRead[]>([]);
  const uploaded = shared?.[0] ?? ownUploaded;
  const setUploaded = shared?.[1] ?? setOwnUploaded;
  // The new payslip may print the old job's pay and tax (Form 12B figures): start from those.
  const printed = persona.slip.previous && persona.slip.previous.gross > 0 ? persona.slip.previous : null;
  const [mode, setMode] = useState<"slips" | "typed">(initial.mode ?? (printed && !(shared?.[0].length ?? 0) ? "typed" : "slips"));
  const [typedGross, setTypedGross] = useState<number | null>(initial.typed?.gross ?? printed?.gross ?? null);
  const [typedTds, setTypedTds] = useState<number | null>(initial.typed?.tds ?? printed?.tds ?? null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [stage, setStage] = useState<"check" | "review" | "sent">(initial.stage ?? "check");

  const oldRange = { from: firstOld, to: Math.min(lastOld, joined - 1) };
  const sorted = useMemo(
    () => sortOldSlips([...mine.filter((s) => monthOrder(s.month)! < joined), ...uploaded], oldRange, persona.slip.name),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [mine, uploaded, oldRange.from, oldRange.to, joined, persona.slip.name],
  );
  const fromSlips = useMemo(() => jobYear(sorted.pays, oldRange.from, oldRange.to), [sorted.pays, oldRange.from, oldRange.to]);
  const old = useMemo(
    () => (mode === "typed" ? (typedGross !== null && typedGross > 0 ? { gross: typedGross, tds: typedTds ?? 0, employerNps: 0 } : null) : fromSlips),
    [mode, typedGross, typedTds, fromSlips],
  );
  const newJobSlips = useMemo(
    () => mine.filter((s) => monthOrder(s.month)! >= joined).map((s) => monthPayOf(s)!).filter(Boolean),
    [mine, joined],
  );

  const r = useMemo(
    () => (current && old ? switchCheck({ joined, current, newJobSlips, old }) : null),
    [current, old, joined, newJobSlips],
  );
  const gapRef = useCountUp(Math.abs(r?.gap ?? 0), (n) => rupees(Math.round(n)));

  if (at === null || start === null || !current)
    return (
      <div className="stack">
        <h1 className="greeting">{t("Changed jobs this year", "इस साल नौकरी बदली")}</h1>
        <Notice colour="amber" title={t("We need the payslip's month", "स्लिप का महीना चाहिए")}>
          {t("This payslip doesn't show its month, so we can't place it in the tax year.", "इस स्लिप पर महीना नहीं है, इसलिए हम इसे टैक्स साल में नहीं रख सकते।")}
        </Notice>
      </div>
    );

  const year = taxYearLabel(start);
  const april = aprilOf(start);
  const march = marchOf(start);
  const joinOptions = monthsBetween(april + 1, at);
  const name = persona.slip.name ?? "";
  const isSample = name === SWITCH_SAMPLE.person;

  const add = async (files: File[]) => {
    if (!files.length) return;
    setError(null);
    setBusy(t("Reading…", "पढ़ रहे हैं…"));
    try {
      const { readFiles } = await import("@/lib/read-file");
      const read = await readFiles(files.slice(0, 24), (m) => setBusy(m[lang]));
      if (!read.slips.length) setError(read.notes[0] ?? t("Couldn't read these files.", "ये फ़ाइलें पढ़ी नहीं गईं।"));
      setUploaded((u) => [...u, ...read.slips]);
      setMode("slips");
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

  // The year at a glance: April to March, old job, gap, new job.
  const timeline = monthsBetween(april, march).map((o) => {
    const oldMonth = fromSlips?.months.find((m) => m.order === o);
    const kind = o >= joined ? "new" : o >= oldRange.from && o <= oldRange.to ? "old" : "gap";
    const estimated = kind === "old" ? mode === "typed" || !oldMonth || oldMonth.estimated : o > at;
    return { o, kind, estimated };
  });

  const nextMonth = at + 1 <= march ? monthLabel(at + 1) : null;
  const marchLabel = monthLabel(march);
  const hrText =
    r &&
    `Hello HR team,

I joined in ${monthLabel(joined)}. Earlier in tax year ${year}, from ${monthLabel(oldRange.from)} to ${monthLabel(oldRange.to)}, I worked for another employer: salary ${rupees(r.old.gross)}, income tax (TDS) cut ${rupees(r.old.tds)}. I'm attaching the declaration of previous employment (Form 12B) and those payslips.

Please add this to my income for ${year}. Tax on the whole year comes to about ${rupees(r.correct.total)}. ${
      r.monthsLeft > 0 && r.perMonth > 0
        ? `To pay it through payroll, please cut ${rupees(r.newMonthlyTds)} a month as TDS from ${nextMonth} to ${marchLabel}.`
        : r.monthsLeft > 0 && r.perMonth < 0
          ? `Too much has been cut so far, so please cut ${rupees(r.newMonthlyTds)} a month as TDS from ${nextMonth} to ${marchLabel}.`
          : ""
    }

Thank you,
${name}`.replace(/\n{3,}/g, "\n\n");

  if (stage === "sent" && r) {
    const steps = [
      { done: true, icon: "check" as const, title: t("You approved", "आपने मंज़ूर किया"), body: t("Old job's pay and tax shared with HR", "पुरानी नौकरी की सैलरी और टैक्स HR को बताया") },
      { done: true, icon: "send" as const, title: t("Sent to HR", "HR को भेजा"), body: t("Request APR-2207", "अनुरोध APR-2207") },
      { done: false, icon: "files" as const, title: t("HR updates your tax", "HR आपका टैक्स बदलता है"), body: t("Usually before the next payroll (mock)", "आम तौर पर अगले पेरोल से पहले (नमूना)") },
      {
        done: false,
        icon: "payslip" as const,
        title: nextMonth ? t(`Payslip from ${nextMonth}`, `${monthHi(at + 1)} की स्लिप`) : t("At filing", "रिटर्न के समय"),
        body: t(`Tax ${rupees(r.newMonthlyTds)} a month, nothing left to pay at filing`, `हर महीने ${rupees(r.newMonthlyTds)} टैक्स, रिटर्न के समय कुछ बाकी नहीं`),
      },
    ];
    return (
      <div className="stack">
        <h1 className="greeting">{t("Changed jobs this year", "इस साल नौकरी बदली")}</h1>
        <div className="ticket">
          <div>
            <p className="eyebrow">{t("Request to HR · mock", "HR को अनुरोध · नमूना")}</p>
            <p className="ticket-ref">APR-2207</p>
          </div>
          <div className="ticket-save">
            <span className="muted small">{t("Interest avoided", "ब्याज से बचे")}</span>
            <b className="lime">{rupees(r.interestIfLeft)}</b>
          </div>
        </div>
        <ol className="stepper">
          {steps.map((st, i) => (
            <li key={i} className={st.done ? "done" : i === 2 ? "current" : undefined}>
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
        <button type="button" className="secondary wide" onClick={() => setStage("check")}>
          {t("Back to the check", "जाँच पर वापस")}
        </button>
      </div>
    );
  }

  if (stage === "review" && r && hrText) {
    return (
      <div className="stack">
        <h1 className="greeting">{t("Changed jobs this year", "इस साल नौकरी बदली")}</h1>
        <section className="card">
          <p className="eyebrow">{t("Your request to HR", "HR को आपका अनुरोध")}</p>
          <blockquote className="quote" translate="no" lang="en">
            {hrText}
          </blockquote>
          <p className="muted small">{t("Mock: nothing is sent to a real HR team in this demo.", "नमूना: इस डेमो में किसी असली HR टीम को कुछ नहीं भेजा जाता।")}</p>
          <div className="button-row">
            <button
              type="button"
              className="primary"
              onClick={() => {
                setStage("sent");
                onSent?.({
                  text: {
                    en: `Old job's pay shared with HR: tax ${rupees(r.newMonthlyTds)} a month from ${nextMonth ?? marchLabel}`,
                    hi: `पुरानी नौकरी की सैलरी HR को बताई: ${nextMonth ? monthHi(at + 1) : monthHi(march)} से हर महीने ${rupees(r.newMonthlyTds)} टैक्स`,
                  },
                  ref: "APR-2207",
                });
              }}
            >
              {t("Send to HR", "HR को भेजें")}
            </button>
            <button type="button" className="secondary" onClick={() => setStage("check")}>
              {t("Cancel", "रद्द करें")}
            </button>
          </div>
        </section>
      </div>
    );
  }

  const top = r ? Math.max(1, r.correct.total, r.projectedCut) : 1;
  const pct = (n: number) => `${Math.max(0, (n / top) * 100)}%`;
  const verdict =
    !r
      ? null
      : r.status === "short"
        ? { colour: "red" as const, title: t(`${rupees(r.gap)} more tax due for ${year}`, `${year} के लिए ${rupees(r.gap)} और टैक्स बाकी`) }
        : r.status === "over"
          ? { colour: "green" as const, title: t(`${rupees(-r.gap)} too much tax cut`, `${rupees(-r.gap)} ज़्यादा टैक्स कटा`) }
          : r.status === "no-overlap"
            ? { colour: "green" as const, title: t("One job this tax year", "इस टैक्स साल में एक ही नौकरी") }
            : { colour: "green" as const, title: t("Both jobs together: on track", "दोनों नौकरियाँ मिलाकर: सब ठीक") };

  return (
    <div className="stack switch">
      <div>
        <h1 className="greeting">{t("Changed jobs this year", "इस साल नौकरी बदली")}</h1>
        <p className="muted small">
          {t(
            "Each employer cuts tax as if its pay were your whole year's. So the ₹75,000 standard deduction and the low slabs get used twice, and the rest is due when you file, with interest.",
            "हर कंपनी ऐसे टैक्स काटती है जैसे उसकी सैलरी ही आपकी पूरे साल की कमाई हो। इसलिए ₹75,000 की स्टैंडर्ड डिडक्शन और नीचे के स्लैब दो बार लग जाते हैं, और बाकी टैक्स रिटर्न भरते समय ब्याज के साथ देना पड़ता है।",
          )}
        </p>
      </div>

      <section className="card" aria-labelledby="sw-year">
        <h2 id="sw-year" className="section-title">
          {t(`Your tax year ${year}`, `आपका टैक्स साल ${year}`)}
        </h2>
        <ol className="sw-timeline" aria-label={t("April to March", "अप्रैल से मार्च")}>
          {timeline.map((m) => (
            <li key={m.o} className={`sw-${m.kind}${m.estimated ? " sw-est" : ""}${m.o === at ? " sw-now" : ""}`} title={monthLabel(m.o)}>
              <span>{short(m.o)}</span>
            </li>
          ))}
        </ol>
        <p className="sw-legend small">
          <span className="sw-key sw-old" /> {t("Old job", "पुरानी नौकरी")}
          <span className="sw-key sw-new" /> {t("This job", "यह नौकरी")}
          <span className="sw-key sw-est" /> {t("Estimated", "अनुमान")}
        </p>
        <div className="field-row">
          <MonthSelect
            label={t("Joined this job in", "यह नौकरी कब शुरू की")}
            value={joined}
            options={joinOptions.length ? joinOptions : [at]}
            lang={lang}
            onChange={(o) => {
              setJoined(o);
              setLastOld(o - 1);
              if (firstOld > o - 1) setFirstOld(april);
            }}
          />
          <MonthSelect label={t("Old job from", "पुरानी नौकरी कब से")} value={firstOld} options={monthsBetween(april, joined - 1)} lang={lang} onChange={setFirstOld} />
          <MonthSelect label={t("Old job until", "पुरानी नौकरी कब तक")} value={Math.min(lastOld, joined - 1)} options={monthsBetween(firstOld, joined - 1)} lang={lang} onChange={setLastOld} />
        </div>
      </section>

      <section className="card" aria-labelledby="sw-old">
        <h2 id="sw-old" className="section-title">
          {t("Your old job's pay this year", "इस साल पुरानी नौकरी की सैलरी")}
        </h2>
        <div className="segmented" role="tablist" aria-label={t("How to add it", "कैसे जोड़ें")}>
          <button type="button" role="tab" aria-selected={mode === "slips"} onClick={() => setMode("slips")}>
            {t("Upload its payslips", "उसकी स्लिप अपलोड करें")}
          </button>
          <button type="button" role="tab" aria-selected={mode === "typed"} onClick={() => setMode("typed")}>
            {t("Type the totals", "कुल रकम लिखें")}
          </button>
        </div>
        {mode === "slips" ? (
          <>
            <label className={`upload-button wide${busy ? " busy" : ""}`}>
              <input type="file" multiple className="visually-hidden" disabled={busy !== null} onChange={(e) => { add([...(e.target.files ?? [])]); e.target.value = ""; }} />
              <Icon name="upload" size={18} />
              <span>{busy ?? t("Upload old job's payslips", "पुरानी नौकरी की स्लिप अपलोड करें")}</span>
            </label>
            {isSample && !uploaded.length && (
              <button type="button" className="link-button" onClick={addSample} disabled={busy !== null}>
                {t("Use the sample: Karan's old job, April to September", "नमूना लें: करन की पुरानी नौकरी, अप्रैल से सितंबर")}
              </button>
            )}
            {error && <p className="red-text small">{error}</p>}
            {fromSlips ? (
              <ul className="sw-slips">
                {fromSlips.months.map((m) => (
                  <li key={m.order} className={m.estimated ? "sw-est" : undefined}>
                    <span>{lang === "hi" ? monthHi(m.order) : monthLabel(m.order)}</span>
                    <span className="muted small">{m.estimated ? t("estimated", "अनुमान") : t("from payslip", "स्लिप से")}</span>
                    <span>{rupees(m.gross)}</span>
                    <span className="muted">{t(`tax ${rupees(m.tds)}`, `टैक्स ${rupees(m.tds)}`)}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="muted small">
                {t(
                  "One payslip is enough to start: months without one are estimated from it. All of them make it exact. Its last payslip often shows the year-to-date totals, which you can type instead.",
                  "शुरुआत के लिए एक स्लिप काफ़ी है: बाकी महीनों का अनुमान उसी से लगेगा। सारी स्लिप हों तो हिसाब सटीक होगा। आखिरी स्लिप पर अक्सर साल की कुल रकम होती है, जिसे आप लिख भी सकते हैं।",
                )}
              </p>
            )}
            {fromSlips && fromSlips.estimated > 0 && (
              <p className="muted small">
                {t(
                  `${fromSlips.estimated} of ${fromSlips.months.length} months are estimated from the payslips you added. Add the rest, or type the totals from Form 16, for an exact answer.`,
                  `${fromSlips.months.length} में से ${fromSlips.estimated} महीनों का अनुमान आपकी स्लिप से लगाया है। सटीक जवाब के लिए बाकी स्लिप जोड़ें, या फ़ॉर्म 16 से कुल रकम लिखें।`,
                )}
              </p>
            )}
            {sorted.skipped.length > 0 && (
              <ul className="muted small sw-skipped">
                {sorted.skipped.map((s, i) => (
                  <li key={i}>
                    {t("Not used", "इस्तेमाल नहीं")}: {s.month ?? s.file} · {SKIP_WHY[s.why][lang]}
                  </li>
                ))}
              </ul>
            )}
          </>
        ) : (
          <>
            {printed && typedGross === printed.gross && (
              <p className="muted small">
                {t(
                  "Filled in from the previous-employer figures printed on your new payslip. Change them if Form 16 says otherwise.",
                  "आपकी नई स्लिप पर छपे पिछले नियोक्ता के आँकड़ों से भरा गया। फ़ॉर्म 16 में अलग हों तो बदल दें।",
                )}
              </p>
            )}
            <div className="field-row">
              <MoneyField label={t("Salary earned there this year", "वहाँ इस साल की कुल सैलरी")} value={typedGross} onChange={setTypedGross} hint={t("Gross, from Form 16 or its last payslip", "ग्रॉस, फ़ॉर्म 16 या आखिरी स्लिप से")} />
              <MoneyField label={t("Tax (TDS) it cut this year", "उसने इस साल कितना टैक्स काटा")} value={typedTds} onChange={setTypedTds} />
            </div>
          </>
        )}
      </section>

      {r && verdict && (
        <>
          <section className={`card sw-result sw-${r.status}`} aria-live="polite">
            <Notice colour={verdict.colour} title={verdict.title}>
              {r.status === "short"
                ? t(
                    `Tax on your whole year is ${rupees(r.correct.total)}. Your two employers will have cut ${rupees(r.projectedCut)} by March.`,
                    `पूरे साल का टैक्स ${rupees(r.correct.total)} है। मार्च तक दोनों कंपनियाँ मिलकर ${rupees(r.projectedCut)} काटेंगी।`,
                  )
                : r.status === "over"
                  ? t(
                      `Tax on your whole year is ${rupees(r.correct.total)}, but ${rupees(r.projectedCut)} will have been cut. You get the difference back when you file, or HR can cut less from now.`,
                      `पूरे साल का टैक्स ${rupees(r.correct.total)} है, पर ${rupees(r.projectedCut)} कटेगा। अंतर रिटर्न भरने पर वापस मिलेगा, या HR अब से कम काट सकता है।`,
                    )
                  : r.status === "no-overlap"
                    ? t("You joined in April, so this tax year has only this job. Nothing to add up.", "आप अप्रैल में जुड़े, इसलिए इस टैक्स साल में सिर्फ़ यही नौकरी है। जोड़ने को कुछ नहीं।")
                    : t(
                        `Tax on your whole year is ${rupees(r.correct.total)} and ${rupees(r.projectedCut)} will have been cut by March. Close enough.`,
                        `पूरे साल का टैक्स ${rupees(r.correct.total)} है और मार्च तक ${rupees(r.projectedCut)} कटेगा। लगभग बराबर।`,
                      )}
            </Notice>

            {r.status !== "no-overlap" && (
              <>
                <p className="big-number sw-gap">
                  <span ref={gapRef}>{rupees(Math.abs(r.gap))}</span>
                  <span className="muted small">{r.gap >= 0 ? t(" to pay", " देना है") : t(" to get back", " वापस मिलेगा")}</span>
                </p>
                <div className="sw-bars" role="img" aria-label={t(`Tax due ${rupees(r.correct.total)}; tax cut ${rupees(r.projectedCut)}`, `देय टैक्स ${rupees(r.correct.total)}; कटा टैक्स ${rupees(r.projectedCut)}`)}>
                  <div className="sw-bar">
                    <span className="sw-bar-label">{t("Tax on your whole year", "पूरे साल का टैक्स")}</span>
                    <span className="sw-track">
                      <i className="sw-due" style={{ width: pct(r.correct.total) }} />
                    </span>
                    <b>{rupees(r.correct.total)}</b>
                  </div>
                  <div className="sw-bar">
                    <span className="sw-bar-label">{t("Cut by both jobs, to March", "दोनों नौकरियों ने काटा, मार्च तक")}</span>
                    <span className="sw-track">
                      <i className="sw-oldcut" style={{ width: pct(r.old.tds) }} />
                      <i className="sw-newcut" style={{ width: pct(r.next.tdsProjected) }} />
                      {r.gap > 0 && <i className="sw-hole" style={{ width: pct(r.gap) }} />}
                    </span>
                    <b>{rupees(r.projectedCut)}</b>
                  </div>
                  <p className="sw-legend small">
                    <span className="sw-key sw-old" /> {t(`Old job ${rupees(r.old.tds)}`, `पुरानी ${rupees(r.old.tds)}`)}
                    <span className="sw-key sw-new" /> {t(`This job ${rupees(r.next.tdsProjected)}`, `यह नौकरी ${rupees(r.next.tdsProjected)}`)}
                    {r.gap > 0 && (
                      <>
                        <span className="sw-key sw-hole" /> {t(`Gap ${rupees(r.gap)}`, `अंतर ${rupees(r.gap)}`)}
                      </>
                    )}
                  </p>
                </div>
              </>
            )}
          </section>

          {r.status === "short" && (
            <section className="card" aria-labelledby="sw-why">
              <h2 id="sw-why" className="section-title">
                {t("Why the gap", "अंतर क्यों है")}
              </h2>
              <ul className="sw-causes">
                {r.causes.doubleDeduction > 0 && (
                  <li>
                    <span className="sw-cause-n">1</span>
                    <span>
                      <b>{t("₹75,000 standard deduction, given twice", "₹75,000 की स्टैंडर्ड डिडक्शन, दो बार")}</b>
                      <span className="muted small">{t("It's allowed once a year, not once a job.", "यह साल में एक बार मिलती है, हर नौकरी पर नहीं।")}</span>
                    </span>
                    <b>{rupees(r.causes.doubleDeduction)}</b>
                  </li>
                )}
                {r.causes.splitSlabs > 0 && (
                  <li>
                    <span className="sw-cause-n">{r.causes.doubleDeduction > 0 ? 2 : 1}</span>
                    <span>
                      <b>{t("Each job taxed at the low slabs", "हर नौकरी ने नीचे के स्लैब से टैक्स काटा")}</b>
                      <span className="muted small">
                        {r.newAlone.total === 0
                          ? t(
                              `This job sees ${rupees(r.next.gross)} for the year, under the ₹12.75L tax-free line, so it cuts no tax. Together you earn ${rupees(r.correct.grossSalary)}.`,
                              `यह नौकरी साल का ${rupees(r.next.gross)} देखती है, जो ₹12.75L की टैक्स-फ़्री सीमा से कम है, इसलिए टैक्स नहीं काटती। दोनों मिलाकर आपकी कमाई ${rupees(r.correct.grossSalary)} है।`,
                            )
                          : t(
                              `This job sees ${rupees(r.next.gross)} for the year and taxes it from the lowest slab. Together you earn ${rupees(r.correct.grossSalary)}, so more of it falls in higher slabs.`,
                              `यह नौकरी साल का ${rupees(r.next.gross)} देखती है और सबसे नीचे के स्लैब से टैक्स लगाती है। दोनों मिलाकर ${rupees(r.correct.grossSalary)} है, इसलिए ज़्यादा हिस्सा ऊँचे स्लैब में आता है।`,
                            )}
                      </span>
                    </span>
                    <b>{rupees(r.causes.splitSlabs)}</b>
                  </li>
                )}
              </ul>
              {r.employerKnows === "no" && (
                <p className="muted small">
                  {t(
                    "Your new employer's tax matches what it would cut without knowing about your old job.",
                    "नई कंपनी का काटा टैक्स वही है जो पुरानी नौकरी के बारे में जाने बिना कटता।",
                  )}
                </p>
              )}
            </section>
          )}

          {(r.status === "short" || r.status === "over") && (
            <section className="lime-card" aria-labelledby="sw-fix">
              <div className="lime-card-body">
                <p className="eyebrow">{t("The fix", "उपाय")}</p>
                {r.monthsLeft > 0 ? (
                  <>
                    <h2 id="sw-fix" className="step-title">
                      {r.perMonth > 0
                        ? t(
                            `Ask HR to cut ${rupees(r.newMonthlyTds)} a month from ${nextMonth} to ${marchLabel}`,
                            `HR से कहें ${monthHi(at + 1)} से ${monthHi(march)} तक हर महीने ${rupees(r.newMonthlyTds)} काटे`,
                          )
                        : t(
                            `Ask HR to cut ${rupees(r.newMonthlyTds)} a month from ${nextMonth} instead of ${rupees(current.tds)}`,
                            `HR से कहें ${monthHi(at + 1)} से ${rupees(current.tds)} की जगह हर महीने ${rupees(r.newMonthlyTds)} काटे`,
                          )}
                    </h2>
                    <p className="small">
                      {r.perMonth > 0
                        ? t(
                            `That's ${rupees(r.perMonth)} more a month for ${r.monthsLeft} months. Share your old job's pay and tax with HR (Form 12B), and the year's tax is fully paid by March: nothing due at filing, no interest.`,
                            `यानी ${r.monthsLeft} महीने तक हर महीने ${rupees(r.perMonth)} ज़्यादा। पुरानी नौकरी की सैलरी और टैक्स HR को बताएँ (फ़ॉर्म 12B), तो मार्च तक साल का टैक्स पूरा: रिटर्न पर कुछ बाकी नहीं, कोई ब्याज नहीं।`,
                          )
                        : t(
                            "Share your old job's pay and tax with HR (Form 12B), so it stops cutting more than the year needs.",
                            "पुरानी नौकरी की सैलरी और टैक्स HR को बताएँ (फ़ॉर्म 12B), ताकि वह साल की ज़रूरत से ज़्यादा न काटे।",
                          )}
                    </p>
                  </>
                ) : (
                  <>
                    <h2 id="sw-fix" className="step-title">
                      {r.gap > 0
                        ? t(`Pay ${rupees(r.gap)} yourself before you file`, `रिटर्न से पहले ${rupees(r.gap)} खुद जमा करें`)
                        : t(`Claim ${rupees(-r.gap)} back when you file`, `रिटर्न भरते समय ${rupees(-r.gap)} वापस लें`)}
                    </h2>
                    <p className="small">
                      {t(
                        "No payroll months are left this tax year, so the difference is settled in your return. Pay it as self-assessment tax before filing to stop more interest building up.",
                        "इस टैक्स साल में पेरोल का कोई महीना नहीं बचा, इसलिए अंतर रिटर्न में निपटेगा। ब्याज और न बढ़े, इसलिए रिटर्न से पहले सेल्फ़-असेसमेंट टैक्स जमा करें।",
                      )}
                    </p>
                  </>
                )}
              </div>
              {r.monthsLeft > 0 && (
                <button type="button" className="lime-strip" onClick={() => setStage("review")}>
                  {t("Write the request to HR", "HR को अनुरोध लिखें")} <Icon name="next" />
                </button>
              )}
            </section>
          )}

          {r.status === "short" && (
            <section className="card sw-ifleft" aria-labelledby="sw-left">
              <h2 id="sw-left" className="section-title">
                {t("If nothing changes", "अगर कुछ न बदले")}
              </h2>
              <div className="sw-left-grid">
                <div>
                  <span className="muted small">{t("Tax to pay when you file", "रिटर्न पर देना होगा")}</span>
                  <b className="red-text">{rupees(r.dueAtFiling)}</b>
                </div>
                <div>
                  <span className="muted small">{t("Interest, if paid by 31 July", "ब्याज, 31 जुलाई तक भरें तो")}</span>
                  <b className="red-text">{r.interestIfLeft > 0 ? `+${rupees(r.interestIfLeft)}` : "₹0"}</b>
                </div>
              </div>
              <p className="muted small">
                {r.interestIfLeft > 0
                  ? t(
                      "When ₹10,000 or more is left after TDS, advance tax was due in four parts (June, September, December, March). Missing them costs 1% a month on each part, plus 1% a month from April until you pay.",
                      "TDS के बाद ₹10,000 या ज़्यादा बचे तो एडवांस टैक्स चार किस्तों में देना था (जून, सितंबर, दिसंबर, मार्च)। किस्त छूटने पर हर किस्त पर 1% महीना, और अप्रैल से भरने तक 1% महीना ब्याज लगता है।",
                    )
                  : t("Under ₹10,000 left after TDS: no interest, just pay it when you file.", "TDS के बाद ₹10,000 से कम बचा: कोई ब्याज नहीं, रिटर्न भरते समय जमा कर दें।")}
              </p>
            </section>
          )}

          <section className="card">
            <p className="eyebrow">{t("Your whole year, worked out once", "आपका पूरा साल, एक बार में")}</p>
            <div className="sw-sum">
              <span>{t("Old job", "पुरानी नौकरी")}</span>
              <b>{rupees(r.old.gross)}</b>
              <span>{t(`This job (${r.next.months} months to March)`, `यह नौकरी (मार्च तक ${r.next.months} महीने)`)}</span>
              <b>{rupees(r.next.gross)}</b>
            </div>
            <Working lines={r.correct.working} lang={lang} />
          </section>
        </>
      )}

      {onAsk && <AskAbout question={t("I changed jobs this year. What should I tell my new employer?", "मैंने इस साल नौकरी बदली। नई कंपनी को क्या बताऊँ?")} onAsk={onAsk} />}
    </div>
  );
}
