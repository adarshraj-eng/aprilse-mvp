"use client";
import Link from "next/link";
import { useMemo, useRef, useState } from "react";
import { rupees } from "@/lib/format";
import { paydaySummary } from "@/lib/payday";
import { PayslipError, type PayslipRead } from "@/lib/payslip";
import { personaFromSlip, type Lang } from "@/lib/personas";
import { sortSlips } from "@/lib/payslip-many";
import type { FilesRead } from "@/lib/read-file";
import { HARD_SAMPLE_FILES, SAMPLE_FILES, type SampleFile } from "@/lib/samples";
import { Icon, type IconName } from "./Icon";
import { COLOUR_LABEL, pick } from "./ui";

type Words = { en: string; hi: string };

/** Samples offered right next to the upload; the rest are under "all". */
const QUICK_SAMPLES = [
  { file: "riya.pdf", name: "Riya" },
  { file: "arjun.pdf", name: "Arjun" },
  { file: "neha.pdf", name: "Neha" },
];

const FEATURES: { icon: IconName; title: Words; body: Words }[] = [
  {
    icon: "files",
    title: { en: "Reads any payslip", hi: "कोई भी सैलरी स्लिप पढ़ता है" },
    body: { en: "PDF, Word, a photo or a scan; one month or a whole year.", hi: "PDF, Word, फ़ोटो या स्कैन; एक महीना या पूरा साल।" },
  },
  {
    icon: "check",
    title: { en: "Checks your tax", hi: "आपका टैक्स जाँचता है" },
    body: { en: "Is the right tax being cut? See the year so far.", hi: "क्या सही टैक्स कट रहा है? साल भर का हिसाब देखें।" },
  },
  {
    icon: "save",
    title: { en: "Suggests one step", hi: "एक कदम सुझाता है" },
    body: { en: "SmartPerks or NPS, a fix for wrong tax, or a raise plan.", hi: "SmartPerks या NPS, गलत कटे टैक्स का हल, या बढ़ोतरी की योजना।" },
  },
  {
    icon: "ask",
    title: { en: "Answers your questions", hi: "आपके सवालों के जवाब देता है" },
    body: { en: "In English, Hindi and 8 more Indian languages. A CA steps in only with your yes.", hi: "अंग्रेज़ी, हिंदी और 8 और भारतीय भाषाओं में। आपकी हाँ पर ही CA जुड़ता है।" },
  },
];

const STEPS: { title: Words; body: Words }[] = [
  {
    title: { en: "Upload your payslip", hi: "अपनी सैलरी स्लिप अपलोड करें" },
    body: { en: "AprilSe reads every line.", hi: "AprilSe हर लाइन पढ़ता है।" },
  },
  {
    title: { en: "See your tax check", hi: "अपनी टैक्स जाँच देखें" },
    body: { en: "Right tax, too much or too little.", hi: "सही टैक्स, ज़्यादा या कम।" },
  },
  {
    title: { en: "Approve one step", hi: "एक कदम मंज़ूर करें" },
    body: { en: "HR gets one request; your next payslip confirms it.", hi: "HR को एक अनुरोध जाता है; अगली स्लिप में पक्का होता है।" },
  },
];

/** Before anything is chosen: where the dashboard will appear. */
function DashboardPlaceholder({ lang, reading }: { lang: Lang; reading: { en: string; hi: string } | null }) {
  const t = pick(lang);
  return (
    <div className="preview preview-empty" aria-live="polite">
      <Icon name="home" size={24} />
      <p className="feature-title">{reading ? reading[lang] : t("Your dashboard appears here", "आपका डैशबोर्ड यहाँ दिखेगा")}</p>
      <p className="muted small">
        {reading
          ? t("This takes a few seconds.", "इसमें कुछ सेकंड लगते हैं।")
          : t("Upload a payslip or pick a sample to see your take-home, tax check and next step.", "अपनी टेक-होम, टैक्स जाँच और अगला कदम देखने के लिए सैलरी स्लिप अपलोड करें या नमूना चुनें।")}
      </p>
    </div>
  );
}

/** After a payslip is read: its take-home, next step and tax check, before going into the app. */
export function DashboardCard({ slips, lang, onOpen }: { slips: PayslipRead[]; lang: Lang; onOpen: () => void }) {
  const t = pick(lang);
  const { persona, summary } = useMemo(() => {
    const p = personaFromSlip(sortSlips(slips)[0] ?? slips[0]);
    return { persona: p, summary: paydaySummary(p) };
  }, [slips]);
  const who = persona.name || t("Your payslip", "आपकी स्लिप");
  return (
    <figure className="preview preview-loaded" aria-labelledby="preview-cap" aria-live="polite">
      <figcaption id="preview-cap" className="preview-cap">
        <span>
          {t("Your dashboard", "आपका डैशबोर्ड")} · {who}, {persona.month}
          {slips.length > 1 && t(` · ${slips.length} payslips read, showing the latest`, ` · ${slips.length} स्लिप पढ़ी गईं, सबसे नई दिख रही है`)}
        </span>
      </figcaption>
      <div className="preview-grid">
        <div className="hero preview-tile">
          <p className="eyebrow">{t("Take-home", "हाथ में आए")}</p>
          <p className="preview-number">{rupees(summary.takeHome)}</p>
          <p className="muted small">{t(`Pay ${rupees(summary.gross)}`, `सैलरी ${rupees(summary.gross)}`)}</p>
        </div>
        {summary.step && (
          <div className="lime-card preview-tile">
            <div className="lime-card-body">
              <p className="eyebrow">{t("Your next step", "आपका अगला कदम")}</p>
              <p className="preview-step">{summary.step.title[lang]}</p>
            </div>
          </div>
        )}
        <div className={`preview-status status-${summary.colour}`}>
          <span className="status-chip">
            <span className="dot" aria-hidden="true" />
            {COLOUR_LABEL[summary.colour][lang]}
          </span>
          <button type="button" className="primary preview-open" onClick={onOpen}>
            {t("Open my dashboard", "मेरा डैशबोर्ड खोलें")}
            <Icon name="next" size={18} />
          </button>
        </div>
      </div>
    </figure>
  );
}

const ACCEPT = ".pdf,.docx,.doc,image/*,.heic,.heif,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document";
const KIND: Record<string, { en: string; hi: string }> = {
  pdf: { en: "PDF", hi: "PDF" },
  docx: { en: "Word", hi: "Word" },
  png: { en: "Photo", hi: "फ़ोटो" },
};

/** A sample chip that opens a list of sample payslips: tap one to read it, or download it. Only one list is open at a time. */
function SampleList({
  label,
  files,
  note,
  busy,
  status,
  lang,
  onRead,
}: {
  label: string;
  files: SampleFile[];
  note: string;
  busy: string | null;
  status: string | null;
  lang: Lang;
  onRead: (file: string, mime: string) => void;
}) {
  const t = pick(lang);
  return (
    <details className="all-samples" name="samples">
      <summary className="chip sample-chip">
        {label} <Icon name="down" size={16} />
      </summary>
      <ul className="sample-list">
        {files.map((s) => {
          const ext = s.file.split(".").pop()!;
          return (
            <li key={s.file} className="sample">
              <button type="button" className="sample-use" disabled={busy !== null} onClick={() => onRead(s.file, s.mime)}>
                {busy === s.file ? (status ?? t("Reading…", "पढ़ रहे हैं…")) : s.title}
              </button>
              <a className="sample-download" href={`/samples/${s.file}`} download={`Sample payslip - ${s.title}.${ext}`}>
                {(KIND[ext] ?? KIND.pdf)[lang]}
                <span className="visually-hidden">{t(`Download the sample: ${s.title}`, `नमूना डाउनलोड करें: ${s.title}`)}</span>
              </a>
            </li>
          );
        })}
      </ul>
      <p className="muted small">{note}</p>
    </details>
  );
}

/** Start screen: upload any payslip file (PDF, Word, photo; one month or many), or try a sample. */
export function Start({ lang, onRead }: { lang: Lang; onRead: (slips: PayslipRead[], notes: string[]) => void }) {
  const t = pick(lang);
  const [busy, setBusy] = useState<string | null>(null);
  const [status, setStatus] = useState<{ en: string; hi: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [over, setOver] = useState(false);
  // What was just read: shown as a small dashboard first, opened only when the person chooses.
  const [picked, setPicked] = useState<{ slips: PayslipRead[]; notes: string[]; who: string } | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const cardRef = useRef<HTMLDivElement>(null);

  const read = async (files: () => Promise<File[]>, who: string) => {
    if (busy) return;
    setBusy(who);
    setError(null);
    setStatus(null);
    // A new file replaces the last one: an old card beside an error would look like this file's result.
    setPicked(null);
    try {
      // The readers load only when needed. PDF and Word text is read here on the device.
      const { readFiles } = await import("@/lib/read-file");
      const result: FilesRead = await readFiles(await files(), setStatus);
      setPicked({ slips: result.slips, notes: result.notes, who });
      // On a phone the card sits below the upload, so bring it into view.
      requestAnimationFrame(() => {
        const card = cardRef.current;
        const stacked = window.matchMedia("(max-width: 759px)").matches;
        if (!card || !stacked || card.getBoundingClientRect().bottom <= window.innerHeight) return;
        const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
        card.scrollIntoView({ behavior: calm ? "auto" : "smooth", block: "nearest" });
      });
    } catch (e) {
      const why = e instanceof PayslipError ? e.message : "Try the payslip file from your HR or payroll portal.";
      setError(t(`We couldn't read this payslip. ${why}`, `यह सैलरी स्लिप पढ़ी नहीं जा सकी। ${why}`));
    } finally {
      setBusy(null);
      setStatus(null);
    }
  };
  const readChosen = (list: FileList | null | undefined) => {
    const files = [...(list ?? [])].slice(0, 24);
    if (files.length) read(async () => files, "upload");
  };
  const readSample = (file: string, mime: string) =>
    read(async () => [new File([await fetch(`/samples/${file}`).then((r) => r.blob())], file, { type: mime })], file);

  return (
    <div className="stack start">
      {/* What AprilSe is and does, before anyone is asked for a file */}
      <section className="intro" aria-labelledby="intro-title">
        <div className="stack">
          <p className="eyebrow lime">{t("Pay and tax coach inside SalarySe", "SalarySe के अंदर सैलरी और टैक्स कोच")}</p>
          <h1 id="intro-title" className="intro-title">
            {t("Know your pay.", "अपनी सैलरी समझें।")}
            <br />
            {t("Keep more of it.", "ज़्यादा बचाएँ।")}
          </h1>
          <p className="muted">
            {t(
              "AprilSe reads your payslip, checks your tax and suggests one step that saves you money. You decide: nothing changes without your yes.",
              "AprilSe आपकी सैलरी स्लिप पढ़ता है, टैक्स जाँचता है और पैसा बचाने का एक कदम सुझाता है। फ़ैसला आपका: आपकी हाँ के बिना कुछ नहीं बदलता।",
            )}
          </p>
          {/* Upload, compact, right where people start: a file, a photo, or a sample. */}
          <div
            id="upload"
            className={`upload-compact${over ? " dropzone-over" : ""}`}
            onDragOver={(e) => {
              e.preventDefault();
              setOver(true);
            }}
            onDragLeave={() => setOver(false)}
            onDrop={(e) => {
              e.preventDefault();
              setOver(false);
              readChosen(e.dataTransfer.files);
            }}
          >
            <div className="upload-main">
              <label className="upload-row">
                <input
                  ref={fileRef}
                  type="file"
                  multiple
                  accept={ACCEPT}
                  className="visually-hidden"
                  disabled={busy !== null}
                  onChange={(e) => {
                    readChosen(e.target.files);
                    e.target.value = "";
                  }}
                />
                <Icon name="upload" size={22} />
                <span className="upload-text">
                  <b>{busy === "upload" ? t("Reading your payslip…", "सैलरी स्लिप पढ़ी जा रही है…") : t("Upload payslip", "सैलरी स्लिप अपलोड करें")}</b>
                  <span className="muted small">
                    {busy === "upload" && status
                      ? status[lang]
                      : t("PDF, Word, photo or scan · one month or a year", "PDF, Word, फ़ोटो या स्कैन · एक महीना या पूरा साल")}
                  </span>
                </span>
                <span className="upload-pill" aria-hidden="true">
                  {t("Choose file", "फ़ाइल चुनें")}
                </span>
              </label>
              <label className="camera-button" title={t("Take a photo of your payslip", "सैलरी स्लिप की फ़ोटो लें")}>
                <input
                  type="file"
                  accept="image/*"
                  capture="environment"
                  className="visually-hidden"
                  disabled={busy !== null}
                  onChange={(e) => {
                    readChosen(e.target.files);
                    e.target.value = "";
                  }}
                />
                <Icon name="camera" size={20} />
                <span className="visually-hidden">{t("Take a photo of your payslip", "सैलरी स्लिप की फ़ोटो लें")}</span>
              </label>
            </div>

            <div id="samples" className="sample-row">
              <span className="muted small">{t("Or try a sample:", "या नमूना आज़माएँ:")}</span>
              {QUICK_SAMPLES.map((q) => {
                const s = SAMPLE_FILES.find((f) => f.file === q.file)!;
                return (
                  <button
                    key={q.file}
                    type="button"
                    className="chip sample-chip"
                    disabled={busy !== null}
                    aria-pressed={picked?.who === s.file}
                    title={s.title}
                    onClick={() => readSample(s.file, s.mime)}
                  >
                    {busy === s.file ? t("Reading…", "पढ़ रहे हैं…") : q.name}
                  </button>
                );
              })}
              <SampleList
                label={t(`All ${SAMPLE_FILES.length}`, `सभी ${SAMPLE_FILES.length}`)}
                files={SAMPLE_FILES}
                note={t("Samples are made-up payslips. Download one to try the upload yourself.", "नमूने बनावटी सैलरी स्लिप हैं। अपलोड आज़माने के लिए कोई एक डाउनलोड करें।")}
                busy={busy}
                status={status?.[lang] ?? null}
                lang={lang}
                onRead={readSample}
              />
              <SampleList
                label={t(`Hardest ${HARD_SAMPLE_FILES.length}`, `सबसे कठिन ${HARD_SAMPLE_FILES.length}`)}
                files={HARD_SAMPLE_FILES}
                note={t(
                  "Made-up stress-test payslips with the hardest complications. Tap one to read it, or download it.",
                  "सबसे कठिन उलझनों वाली बनावटी टेस्ट स्लिप। पढ़ने के लिए किसी पर टैप करें, या डाउनलोड करें।",
                )}
                busy={busy}
                status={status?.[lang] ?? null}
                lang={lang}
                onRead={readSample}
              />
            </div>
          </div>
          <p className="muted upload-note">
            {t(
              "PDF and Word are read on your phone. Photos, scans and unclear lines are read by AI (Google Gemini). AprilSe never keeps PAN or bank details.",
              "PDF और Word आपके फ़ोन पर ही पढ़े जाते हैं। फ़ोटो, स्कैन और अस्पष्ट लाइनें AI (Google Gemini) पढ़ता है। AprilSe PAN या बैंक जानकारी नहीं रखता।",
            )}
          </p>
          {error && (
            <p className="error" role="alert">
              {error}
            </p>
          )}
        </div>
        <div ref={cardRef} className="preview-slot">
          {picked ? (
            <DashboardCard slips={picked.slips} lang={lang} onOpen={() => onRead(picked.slips, picked.notes)} />
          ) : (
            <DashboardPlaceholder
              lang={lang}
              reading={busy ? (status ?? { en: "Reading your payslip…", hi: "सैलरी स्लिप पढ़ी जा रही है…" }) : null}
            />
          )}
        </div>
      </section>

      <Link href="/employer" className="life-banner employer-link">
        <span className="life-banner-icon" aria-hidden="true">
          <Icon name="briefcase" size={22} />
        </span>
        <span>
          <b>{t("For employers", "कंपनियों के लिए")}</b>
          <span className="small">{t("Find tax errors before payroll closes", "पेरोल बंद होने से पहले टैक्स की ग़लतियाँ पकड़ें")}</span>
        </span>
        <Icon name="next" />
      </Link>

      <section aria-labelledby="does-title" className="stack">
        <h2 id="does-title" className="section-title">
          {t("What AprilSe does", "AprilSe क्या करता है")}
        </h2>
        <ul className="features">
          {FEATURES.map((f) => (
            <li key={f.icon} className="feature">
              <Icon name={f.icon} size={22} />
              <p className="feature-title">{f.title[lang]}</p>
              <p className="muted">{f.body[lang]}</p>
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="how-title" className="stack">
        <h2 id="how-title" className="section-title">
          {t("How it works", "यह कैसे काम करता है")}
        </h2>
        <ol className="steps">
          {STEPS.map((s) => (
            <li key={s.title.en}>
              <span>
                <b>{s.title[lang]}</b>
                <br />
                <span className="muted">{s.body[lang]}</span>
              </span>
            </li>
          ))}
        </ol>
      </section>
    </div>
  );
}
