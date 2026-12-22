"use client";
import { useEffect, useRef, useState } from "react";
import { setPasswordAsker } from "@/lib/pdf-password";
import type { Lang } from "@/lib/personas";
import { Icon } from "./Icon";
import { pick } from "./ui";

/** Asks for a locked payslip PDF's password. Mounted once; any screen that reads files can bring it up. */
export function PasswordDialog({ lang }: { lang: Lang }) {
  const t = pick(lang);
  const box = useRef<HTMLDialogElement>(null);
  const answer = useRef<((v: string | null) => void) | null>(null);
  const [ask, setAsk] = useState<{ file: string; wrong: boolean } | null>(null);
  const [value, setValue] = useState("");
  const [show, setShow] = useState(false);

  useEffect(() => {
    setPasswordAsker(
      (file, wrong) =>
        new Promise((resolve) => {
          answer.current?.(null);
          answer.current = resolve;
          setAsk({ file, wrong });
          if (!wrong) setValue("");
          if (!box.current?.open) box.current?.showModal();
        }),
    );
    return () => setPasswordAsker(null);
  }, []);

  // Escape is handled by onCancel, not onClose: "close" fires late, and would cancel the next try after a wrong password.
  const finish = (v: string | null) => {
    const done = answer.current;
    answer.current = null;
    if (box.current?.open) box.current.close();
    if (!v) setValue("");
    done?.(v);
  };

  return (
    <dialog ref={box} className="pdf-lock" aria-labelledby="pdf-lock-title" onCancel={() => finish(null)}>
      <form
        className="stack"
        onSubmit={(e) => {
          e.preventDefault();
          if (value) finish(value);
        }}
      >
        <span className="pdf-lock-icon">
          <Icon name="shield" size={26} />
        </span>
        <h2 id="pdf-lock-title" className="section-title">
          {t("This payslip is locked", "यह सैलरी स्लिप लॉक है")}
        </h2>
        <p className="muted small">
          {t("Often your PAN in capitals, or your date of birth.", "अक्सर बड़े अक्षरों में PAN, या जन्म तारीख़।")}
        </p>
        <label className="field">
          <span className="visually-hidden">{t("PDF password", "PDF का पासवर्ड")}</span>
          <input
            type={show ? "text" : "password"}
            autoFocus
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
            value={value}
            placeholder={t("PDF password", "PDF का पासवर्ड")}
            aria-invalid={ask?.wrong || undefined}
            aria-describedby="pdf-lock-note"
            onChange={(e) => setValue(e.target.value)}
          />
        </label>
        <label className="pdf-lock-show">
          <input type="checkbox" checked={show} onChange={(e) => setShow(e.target.checked)} /> {t("Show password", "पासवर्ड दिखाएँ")}
        </label>
        <p id="pdf-lock-note" className={ask?.wrong ? "error" : "muted small"} role={ask?.wrong ? "alert" : undefined}>
          {ask?.wrong
            ? t("That didn't open it. Check capitals and try again.", "इससे नहीं खुला। बड़े-छोटे अक्षर देखकर फिर कोशिश करें।")
            : t("Used on this device only. Never sent or saved.", "सिर्फ़ इसी डिवाइस पर इस्तेमाल होता है। न भेजा जाता है, न सहेजा जाता है।")}
        </p>
        <div className="button-row">
          <button type="submit" className="primary" disabled={!value}>
            {t("Unlock and read", "खोलें और पढ़ें")}
          </button>
          <button type="button" className="secondary" onClick={() => finish(null)}>
            {t("Cancel", "रद्द करें")}
          </button>
        </div>
      </form>
    </dialog>
  );
}
