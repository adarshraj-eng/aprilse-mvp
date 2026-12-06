"use client";
import { useState } from "react";
import { PayslipError, type PayslipRead } from "@/lib/payslip";
import type { Lang } from "@/lib/personas";
import { SAMPLE_SLIPS } from "@/lib/samples";
import { Icon } from "./Icon";
import { pick } from "./ui";

const MAX_BYTES = 5 * 1024 * 1024;

/** Start screen: upload a payslip PDF, or try one of the sample payslips. */
export function Start({ lang, onRead }: { lang: Lang; onRead: (slip: PayslipRead) => void }) {
  const t = pick(lang);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [over, setOver] = useState(false);

  const read = async (bytes: () => Promise<ArrayBuffer>, who: string) => {
    if (busy) return;
    setBusy(who);
    setError(null);
    try {
      // The PDF reader loads only when needed, and the file is read here on the phone.
      const { readPayslipPdf } = await import("@/lib/payslip-pdf");
      onRead(await readPayslipPdf(new Uint8Array(await bytes())));
    } catch (e) {
      const why = e instanceof PayslipError ? e.message : "Try the payslip PDF from your HR or payroll portal.";
      setError(t(`We couldn't read this payslip. ${why}`, `यह सैलरी स्लिप पढ़ी नहीं जा सकी। ${why}`));
    } finally {
      setBusy(null);
    }
  };

  const readFile = (file: File | undefined) => {
    if (!file) return;
    if (file.type !== "application/pdf" && !file.name.toLowerCase().endsWith(".pdf")) {
      setError(t("Please choose a PDF file.", "कृपया PDF फ़ाइल चुनें।"));
      return;
    }
    if (file.size > MAX_BYTES) {
      setError(
        t(
          "This file is over 5 MB. A payslip PDF is usually much smaller.",
          "यह फ़ाइल 5 MB से बड़ी है। सैलरी स्लिप की PDF आम तौर पर बहुत छोटी होती है।",
        ),
      );
      return;
    }
    read(() => file.arrayBuffer(), "upload");
  };

  return (
    <div className="stack">
      <div>
        <h1 className="greeting">{t("check your payslip", "अपनी सैलरी स्लिप जाँचें")}</h1>
        <p className="muted small">
          {t(
            "Upload this month's payslip. AprilSe explains each line, checks your tax, and suggests one step.",
            "इस महीने की सैलरी स्लिप अपलोड करें। AprilSe हर लाइन समझाता है, टैक्स जाँचता है, और एक कदम सुझाता है।",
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
              readFile(e.dataTransfer.files[0]);
            }}
          >
            <input
              type="file"
              accept="application/pdf,.pdf"
              className="visually-hidden"
              disabled={busy !== null}
              onChange={(e) => {
                readFile(e.target.files?.[0]);
                e.target.value = "";
              }}
            />
            <span className="dropzone-icon" aria-hidden="true">
              <Icon name="upload" size={30} />
            </span>
            <span className="dropzone-title">
              {busy === "upload"
                ? t("Reading your payslip…", "सैलरी स्लिप पढ़ी जा रही है…")
                : t("Upload payslip PDF", "सैलरी स्लिप PDF अपलोड करें")}
            </span>
            <span className="muted small">
              {t("Read on your phone. The file isn't sent anywhere.", "फ़ाइल आपके फ़ोन पर ही पढ़ी जाती है, कहीं भेजी नहीं जाती।")}
            </span>
          </label>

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
            {SAMPLE_SLIPS.map((s) => (
              <li key={s.id} className="sample">
                <button
                  type="button"
                  className="sample-use"
                  disabled={busy !== null}
                  onClick={() => read(() => fetch(`/samples/${s.id}.pdf`).then((r) => r.arrayBuffer()), s.id)}
                >
                  {busy === s.id ? t("Reading…", "पढ़ रहे हैं…") : s.title}
                </button>
                <a className="sample-download" href={`/samples/${s.id}.pdf`} download={`Sample payslip - ${s.title}.pdf`}>
                  {t("PDF", "PDF")}
                  <span className="visually-hidden">{t(`Download the sample: ${s.title}`, `नमूना डाउनलोड करें: ${s.title}`)}</span>
                </a>
              </li>
            ))}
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
