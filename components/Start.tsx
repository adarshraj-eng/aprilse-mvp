"use client";
import { useState } from "react";
import { PayslipError, type PayslipRead } from "@/lib/payslip";
import type { Lang } from "@/lib/personas";
import type { FilesRead } from "@/lib/read-file";
import { SAMPLE_FILES } from "@/lib/samples";
import { Icon } from "./Icon";
import { pick } from "./ui";

const ACCEPT = ".pdf,.docx,.doc,image/*,.heic,.heif,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document";
const KIND: Record<string, { en: string; hi: string }> = {
  pdf: { en: "PDF", hi: "PDF" },
  docx: { en: "Word", hi: "Word" },
  png: { en: "photo", hi: "फ़ोटो" },
};

/** Start screen: upload any payslip file (PDF, Word, photo; one month or many), or try a sample. */
export function Start({ lang, onRead }: { lang: Lang; onRead: (slips: PayslipRead[], notes: string[]) => void }) {
  const t = pick(lang);
  const [busy, setBusy] = useState<string | null>(null);
  const [status, setStatus] = useState<{ en: string; hi: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [over, setOver] = useState(false);

  const read = async (files: () => Promise<File[]>, who: string) => {
    if (busy) return;
    setBusy(who);
    setError(null);
    setStatus(null);
    try {
      // The readers load only when needed. PDF and Word text is read here on the device.
      const { readFiles } = await import("@/lib/read-file");
      const result: FilesRead = await readFiles(await files(), setStatus);
      onRead(result.slips, result.notes);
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
    <div className="stack">
      <div>
        <h1 className="greeting">{t("check your payslip", "अपनी सैलरी स्लिप जाँचें")}</h1>
        <p className="muted small">
          {t(
            "Upload your payslip. AprilSe explains each line, checks your tax, and suggests one step.",
            "अपनी सैलरी स्लिप अपलोड करें। AprilSe हर लाइन समझाता है, टैक्स जाँचता है, और एक कदम सुझाता है।",
          )}
        </p>
      </div>

      <div className="start-grid">
        <div className="stack">
          <label
            className={`dropzone${over ? " dropzone-over" : ""}`}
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
            <input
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
            <span className="dropzone-icon" aria-hidden="true">
              <Icon name="upload" size={30} />
            </span>
            <span className="dropzone-title">
              {busy === "upload" ? t("Reading your payslip…", "सैलरी स्लिप पढ़ी जा रही है…") : t("upload payslip", "सैलरी स्लिप अपलोड करें")}
            </span>
            <span className="muted small">
              {busy === "upload" && status
                ? status[lang]
                : t("One month or a whole year, in one file or several", "एक महीना या पूरा साल, एक फ़ाइल में या कई में")}
            </span>
            <span className="format-row" aria-hidden="true">
              <span>PDF</span>
              <span>Word</span>
              <span>{t("photo", "फ़ोटो")}</span>
              <span>{t("scan", "स्कैन")}</span>
            </span>
          </label>

          <label className="camera">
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
            <Icon name="camera" size={22} />
            <span>
              <b>{t("Take a photo of your payslip", "सैलरी स्लिप की फ़ोटो लें")}</b>
              <br />
              <span className="muted small">{t("On a phone, this opens the camera", "फ़ोन पर कैमरा खुलेगा")}</span>
            </span>
          </label>

          <p className="muted small">
            {t(
              "PDF and Word files are read on your phone. Photos, scans and unusual layouts are read by AI (Google Gemini), which never keeps PAN or bank details.",
              "PDF और Word फ़ाइलें आपके फ़ोन पर ही पढ़ी जाती हैं। फ़ोटो, स्कैन और अलग तरह की स्लिप AI (Google Gemini) पढ़ता है, जो PAN या बैंक जानकारी नहीं रखता।",
            )}
          </p>

          {error && (
            <p className="error" role="alert">
              {error}
            </p>
          )}
        </div>

        <section aria-labelledby="samples-title" className="stack">
          <p id="samples-title" className="eyebrow">
            {t("No payslip handy? Try a sample", "सैलरी स्लिप नहीं है? नमूना आज़माएँ")}
          </p>
          <ul className="sample-list">
            {SAMPLE_FILES.map((s) => {
              const ext = s.file.split(".").pop()!;
              return (
                <li key={s.file} className="sample">
                  <button type="button" className="sample-use" disabled={busy !== null} onClick={() => readSample(s.file, s.mime)}>
                    {busy === s.file ? (status?.[lang] ?? t("Reading…", "पढ़ रहे हैं…")) : s.title}
                  </button>
                  <a className="sample-download" href={`/samples/${s.file}`} download={`Sample payslip - ${s.title}.${ext}`}>
                    {(KIND[ext] ?? KIND.pdf)[lang]}
                    <span className="visually-hidden">{t(`Download the sample: ${s.title}`, `नमूना डाउनलोड करें: ${s.title}`)}</span>
                  </a>
                </li>
              );
            })}
          </ul>
          <p className="muted small">
            {t(
              "Samples are made-up payslips. Download one to try the upload yourself.",
              "नमूने बनावटी सैलरी स्लिप हैं। अपलोड आज़माने के लिए कोई एक डाउनलोड करें।",
            )}
          </p>
        </section>
      </div>
    </div>
  );
}
