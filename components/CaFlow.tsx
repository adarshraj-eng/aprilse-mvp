"use client";
// Talk to a CA (demo): a guided flow inside the chat. Tell us what you need, pick a time, say yes to
// sharing, then see the one-page case brief the CA would get. No real CA is booked and nothing is sent.
// Also holds the attach button and file pills, shared with the chat's typing box.
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { looksSensitive } from "@/lib/answers";
import { MAX_ATTACHMENTS, MAX_ATTACHMENT_BYTES, MAX_ATTACHMENTS_TOTAL_BYTES, base64Bytes, type ChatAttachment } from "@/lib/api-types";
import { CA_TOPICS, caBrief, caRef, descriptionHint, slotLabel, type CaBrief, type CaDraft, type CaSlot } from "@/lib/ca-brief";
import { paydaySummary } from "@/lib/payday";
import type { Lang, Persona } from "@/lib/personas";
import { Icon } from "./Icon";
import { pick } from "./ui";

type W = { en: string; hi: string };

// ---------- Attachments ----------

const FILE_WORDS = {
  type: { en: "Attach a photo, a screenshot or a PDF.", hi: "फ़ोटो, स्क्रीनशॉट या PDF जोड़ें।" },
  big: { en: "Each file must be under 3 MB.", hi: "हर फ़ाइल 3 MB से छोटी होनी चाहिए।" },
  together: {
    en: "Together the files must be under about 3 MB. Attach a smaller file.",
    hi: "दोनों फ़ाइलें मिलाकर लगभग 3 MB से छोटी होनी चाहिए। छोटी फ़ाइल जोड़ें।",
  },
  many: { en: `You can attach up to ${MAX_ATTACHMENTS} files.`, hi: `आप ज़्यादा से ज़्यादा ${MAX_ATTACHMENTS} फ़ाइलें जोड़ सकते हैं।` },
  open: {
    en: "This file couldn't be opened. Take a screenshot of it and attach that.",
    hi: "यह फ़ाइल खुल नहीं पाई। इसका स्क्रीनशॉट लेकर जोड़ें।",
  },
} satisfies Record<string, W>;

class AttachError extends Error {
  constructor(readonly words: W) {
    super(words.en);
  }
}

function toBase64(data: ArrayBuffer): string {
  const bytes = new Uint8Array(data);
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

/** Photos are made into smaller JPGs (at most 1600 px), so they upload fast; PDFs go as they are. */
export async function readAttachment(file: File): Promise<ChatAttachment> {
  const name = file.name || "file";
  const pdf = file.type === "application/pdf" || /\.pdf$/i.test(name);
  const image = file.type.startsWith("image/") || /\.(jpe?g|png|webp|heic|heif|gif|bmp)$/i.test(name);
  if (!pdf && !image) throw new AttachError(FILE_WORDS.type);
  if (pdf) {
    if (file.size > MAX_ATTACHMENT_BYTES) throw new AttachError(FILE_WORDS.big);
    return { name, mimeType: "application/pdf", data: toBase64(await file.arrayBuffer()) };
  }
  if (file.size > 25 * 1024 * 1024) throw new AttachError(FILE_WORDS.big);
  try {
    const bmp = await createImageBitmap(file);
    const scale = Math.min(1, 1600 / Math.max(bmp.width, bmp.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bmp.width * scale);
    canvas.height = Math.round(bmp.height * scale);
    canvas.getContext("2d")!.drawImage(bmp, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/jpeg", 0.85));
    if (!blob) throw new Error("no image");
    if (blob.size > MAX_ATTACHMENT_BYTES) throw new AttachError(FILE_WORDS.big);
    return { name, mimeType: "image/jpeg", data: toBase64(await blob.arrayBuffer()) };
  } catch (e) {
    if (e instanceof AttachError) throw e;
    // iPhone photos (HEIC) can't be drawn in every browser; Gemini reads them as they are.
    const heic = /\.(heic|heif)$/i.test(name) || /heic|heif/.test(file.type);
    if (heic && file.size <= MAX_ATTACHMENT_BYTES)
      return { name, mimeType: /heif/.test(file.type) ? "image/heif" : "image/heic", data: toBase64(await file.arrayBuffer()) };
    throw new AttachError(FILE_WORDS.open);
  }
}

/** Adds picked files to the ones already attached, within the limits: the new list, and any problem in words. */
export async function addAttachments(current: ChatAttachment[], picked: File[]): Promise<{ files: ChatAttachment[]; error: W | null }> {
  const files = [...current];
  let error: W | null = null;
  for (const f of picked) {
    if (files.length >= MAX_ATTACHMENTS) {
      error = FILE_WORDS.many;
      break;
    }
    try {
      const a = await readAttachment(f);
      const total = files.reduce((t, x) => t + base64Bytes(x.data), 0) + base64Bytes(a.data);
      if (total > MAX_ATTACHMENTS_TOTAL_BYTES) {
        error = FILE_WORDS.together;
        continue;
      }
      files.push(a);
    } catch (e) {
      error = e instanceof AttachError ? e.words : FILE_WORDS.open;
    }
  }
  return { files, error };
}

function Paperclip() {
  return (
    <svg className="icon" width={20} height={20} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.9} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
      <path d="M20 11.5 12.2 19.3a5 5 0 0 1-7.1-7.1l8.1-8.1a3.4 3.4 0 0 1 4.8 4.8l-8.1 8.1a1.7 1.7 0 0 1-2.4-2.4l7.4-7.4" />
    </svg>
  );
}

/** The paperclip: opens the file picker for photos, screenshots and PDFs. */
export function AttachButton({
  lang,
  disabled,
  onFiles,
  label,
  describedBy,
}: {
  lang: Lang;
  disabled?: boolean;
  onFiles: (files: File[]) => void;
  /** Shown next to the paperclip; without it the button is icon-only. */
  label?: string;
  describedBy?: string;
}) {
  const t = pick(lang);
  const input = useRef<HTMLInputElement>(null);
  const name = t("Attach a photo or PDF", "फ़ोटो या PDF जोड़ें");
  return (
    <>
      <button
        type="button"
        className={label ? "ghost small-button attach-button-text" : "attach-button"}
        disabled={disabled}
        onClick={() => input.current?.click()}
        aria-label={label ? undefined : name}
        aria-describedby={describedBy}
        title={name}
      >
        <Paperclip />
        {label && <span>{label}</span>}
      </button>
      <input
        ref={input}
        type="file"
        accept="image/*,application/pdf"
        multiple
        hidden
        tabIndex={-1}
        onChange={(e) => {
          const list = Array.from(e.target.files ?? []);
          e.target.value = "";
          if (list.length) onFiles(list);
        }}
      />
    </>
  );
}

const THUMB_TYPES = ["image/jpeg", "image/png", "image/webp"];

/** Files waiting to be sent: a small picture for photos, the name for PDFs, each with a remove button. */
export function AttachmentPills({ files, lang, onRemove }: { files: ChatAttachment[]; lang: Lang; onRemove?: (i: number) => void }) {
  const t = pick(lang);
  return (
    <ul className="attach-list" aria-label={t("Attached files", "जोड़ी गई फ़ाइलें")}>
      {files.map((f, i) => (
        <li key={`${i}-${f.name}`} className="attach-pill">
          {THUMB_TYPES.includes(f.mimeType) ? (
            <span className="attach-thumb" style={{ backgroundImage: `url("data:${f.mimeType};base64,${f.data}")` }} aria-hidden="true" />
          ) : (
            <span className="attach-icon" aria-hidden="true">
              <Icon name="files" size={16} />
            </span>
          )}
          <span className="attach-name">{f.name}</span>
          {onRemove && (
            <button type="button" className="attach-remove" onClick={() => onRemove(i)} aria-label={t(`Remove ${f.name}`, `${f.name} हटाएँ`)}>
              <svg width={14} height={14} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" aria-hidden="true" focusable="false">
                <path d="M6 6l12 12M18 6 6 18" />
              </svg>
            </button>
          )}
        </li>
      ))}
    </ul>
  );
}

// ---------- The flow ----------

const STEPS: CaDraft["step"][] = ["need", "time", "consent", "done"];

export function CaFlow({
  persona,
  lang,
  draft,
  setDraft,
  onClose,
  onDecide,
}: {
  persona: Persona;
  lang: Lang;
  draft: CaDraft;
  setDraft: (fn: (d: CaDraft) => CaDraft) => void;
  onClose: () => void;
  /** Yes books the (demo) call with the brief; no closes the flow with nothing shared. */
  onDecide: (yes: boolean, d: CaDraft) => void;
}) {
  const t = pick(lang);
  const heading = useRef<HTMLHeadingElement>(null);
  const n = STEPS.indexOf(draft.step) + 1;

  // Each step starts at its heading, for keyboards and screen readers.
  useEffect(() => {
    heading.current?.focus();
  }, [draft.step]);

  const title =
    draft.step === "need"
      ? t("Tell us what you need", "बताइए आपको क्या मदद चाहिए")
      : draft.step === "time"
        ? t("Pick a time", "समय चुनें")
        : draft.step === "consent"
          ? t("Share your payslip summary and this brief with the CA?", "अपनी सैलरी स्लिप का सार और यह ब्रीफ़ CA से साझा करें?")
          : t("Booked (demo)", "बुक हो गया (डेमो)");

  return (
    <section className="ca-flow" aria-label={t("Talk to a CA", "CA से बात करें")}>
      <div className="ca-progress">
        <p className="small muted">
          {t(`Step ${n} of 4`, `चरण ${n} / 4`)} <span className="demo-badge">{t("Demo", "डेमो")}</span>
        </p>
        <ol className="ca-bars" aria-hidden="true">
          {STEPS.map((s, i) => (
            <li key={s} data-done={i < n ? "true" : undefined} />
          ))}
        </ol>
      </div>
      <h3 className="section-title ca-title" ref={heading} tabIndex={-1}>
        {title}
      </h3>
      {draft.step === "need" && <NeedStep draft={draft} setDraft={setDraft} lang={lang} />}
      {draft.step === "time" && <TimeStep draft={draft} setDraft={setDraft} lang={lang} />}
      {draft.step === "consent" && <ConsentStep persona={persona} draft={draft} setDraft={setDraft} lang={lang} onDecide={onDecide} />}
      {draft.step === "done" && <DoneStep persona={persona} draft={draft} lang={lang} onClose={onClose} />}
    </section>
  );
}

function NeedStep({ draft, setDraft, lang }: { draft: CaDraft; setDraft: (fn: (d: CaDraft) => CaDraft) => void; lang: Lang }) {
  const t = pick(lang);
  const id = useId();
  const box = useRef<HTMLTextAreaElement>(null);
  const [tried, setTried] = useState(false);
  const [attaching, setAttaching] = useState(false);
  const [fileError, setFileError] = useState<W | null>(null);
  const short = descriptionHint(draft.description, lang);
  const sensitive = looksSensitive(draft.description);
  const hint = sensitive
    ? t("Please remove PAN, Aadhaar or OTP numbers. The CA doesn't need them.", "कृपया PAN, आधार या OTP नंबर हटा दें। CA को इनकी ज़रूरत नहीं।")
    : short && (tried || draft.description.trim())
      ? short
      : null;

  const next = () => {
    if (!draft.topic || short || sensitive) {
      setTried(true);
      if (draft.topic) box.current?.focus();
      return;
    }
    setDraft((d) => ({ ...d, step: "time" }));
  };

  const addFiles = async (list: File[]) => {
    setAttaching(true);
    const r = await addAttachments(draft.files, list);
    setDraft((d) => ({ ...d, files: r.files }));
    setFileError(r.error);
    setAttaching(false);
  };

  return (
    <>
      <p className="muted">
        {t(
          "A CA can help faster when the question is clear. Pick a topic and say what happened.",
          "सवाल साफ़ हो तो CA जल्दी मदद कर पाता है। विषय चुनें और बताइए क्या हुआ।",
        )}
      </p>
      <fieldset className="ca-field">
        <legend className="ca-label">{t("Topic", "विषय")}</legend>
        <div className="chips ca-topics">
          {CA_TOPICS.map((c) => (
            <button
              key={c.id}
              type="button"
              className="chip"
              aria-pressed={draft.topic === c.id}
              onClick={() => setDraft((d) => ({ ...d, topic: c.id }))}
            >
              {c[lang]}
            </button>
          ))}
        </div>
        {tried && !draft.topic && (
          <p className="ca-hint" role="alert">
            {t("Pick the topic closest to your question.", "अपने सवाल से मिलता विषय चुनें।")}
          </p>
        )}
      </fieldset>

      <div className="ca-field">
        <label className="ca-label" htmlFor={`${id}-desc`}>
          {t("Describe your question", "अपना सवाल लिखें")}
        </label>
        <textarea
          id={`${id}-desc`}
          ref={box}
          className="ca-textarea"
          rows={4}
          maxLength={600}
          value={draft.description}
          aria-describedby={`${id}-hint`}
          aria-invalid={Boolean(tried && (short || sensitive)) || undefined}
          placeholder={t(
            "For example: my tax cut went up in March and I don't know why.",
            "जैसे: मार्च में मेरा टैक्स ज़्यादा कटा और समझ नहीं आया क्यों।",
          )}
          onChange={(e) => setDraft((d) => ({ ...d, description: e.target.value, prefilled: false }))}
        />
        <div id={`${id}-hint`} aria-live="polite">
          {hint ? (
            <p className={sensitive ? "ca-hint ca-hint-warn" : "ca-hint"}>{hint}</p>
          ) : draft.prefilled ? (
            <p className="small muted">{t("Filled in from your chat. Edit it so a CA can follow it.", "आपकी चैट से भरा गया है। इसे बदलें ताकि CA समझ सके।")}</p>
          ) : null}
        </div>
      </div>

      <div className="ca-field">
        <div className="ca-attach-row">
          <AttachButton
            lang={lang}
            label={t("Attach a photo or PDF", "फ़ोटो या PDF जोड़ें")}
            disabled={attaching || draft.files.length >= MAX_ATTACHMENTS}
            onFiles={addFiles}
            describedBy={`${id}-files`}
          />
        </div>
        {draft.files.length > 0 && (
          <AttachmentPills files={draft.files} lang={lang} onRemove={(i) => setDraft((d) => ({ ...d, files: d.files.filter((_, j) => j !== i) }))} />
        )}
        <p className="attach-note" id={`${id}-files`}>
          {t(
            "In this demo, files stay on your device; only their names go in the brief. Hide PAN and Aadhaar first.",
            "इस डेमो में फ़ाइलें आपके डिवाइस पर ही रहती हैं; ब्रीफ़ में सिर्फ़ उनके नाम जाते हैं। पहले PAN और आधार छिपा दें।",
          )}
        </p>
        {fileError && (
          <p className="attach-error" role="alert">
            {fileError[lang]}
          </p>
        )}
      </div>

      <div className="button-row ca-actions">
        <button type="button" className="primary" onClick={next} disabled={attaching}>
          {t("Next: Pick a time", "आगे: समय चुनें")}
        </button>
      </div>
    </>
  );
}

function TimeStep({ draft, setDraft, lang }: { draft: CaDraft; setDraft: (fn: (d: CaDraft) => CaDraft) => void; lang: Lang }) {
  const t = pick(lang);
  const id = useId();
  const [tried, setTried] = useState(false);
  const days = useMemo(() => {
    const out: { day: string; slots: CaSlot[] }[] = [];
    for (const s of draft.slots) {
      const last = out[out.length - 1];
      if (last?.day === s.day) last.slots.push(s);
      else out.push({ day: s.day, slots: [s] });
    }
    return out;
  }, [draft.slots]);

  return (
    <>
      <p className="muted">
        {t("These times are made up for the demo. No real CA is booked.", "ये समय डेमो के लिए बनाए गए हैं। कोई असली CA बुक नहीं होता।")}
      </p>
      <div className="ca-days">
        {days.map((d) => (
          <fieldset key={d.day} className="ca-day">
            <legend className="ca-label">{slotLabel(d.slots[0], lang).day}</legend>
            <div className="ca-slots">
              {d.slots.map((s) => (
                <label key={s.id} className="ca-slot">
                  <input
                    type="radio"
                    name={`${id}-slot`}
                    value={s.id}
                    checked={draft.slot?.id === s.id}
                    onChange={() => setDraft((d) => ({ ...d, slot: s }))}
                  />
                  <span>{slotLabel(s, lang).time}</span>
                </label>
              ))}
            </div>
          </fieldset>
        ))}
      </div>
      <p className="small muted">{t("India time. A call takes about 20 minutes.", "भारतीय समय। कॉल लगभग 20 मिनट की होती है।")}</p>
      {tried && !draft.slot && (
        <p className="ca-hint" role="alert">
          {t("Pick a time first.", "पहले समय चुनें।")}
        </p>
      )}
      <div className="button-row ca-actions">
        <button type="button" className="ghost" onClick={() => setDraft((d) => ({ ...d, step: "need" }))}>
          {t("Back", "पीछे")}
        </button>
        <button
          type="button"
          className="primary"
          onClick={() => (draft.slot ? setDraft((d) => ({ ...d, step: "consent" })) : setTried(true))}
        >
          {t("Next: Check and share", "आगे: देखें और साझा करें")}
        </button>
      </div>
    </>
  );
}

function ConsentStep({
  persona,
  draft,
  setDraft,
  lang,
  onDecide,
}: {
  persona: Persona;
  draft: CaDraft;
  setDraft: (fn: (d: CaDraft) => CaDraft) => void;
  lang: Lang;
  onDecide: (yes: boolean, d: CaDraft) => void;
}) {
  const t = pick(lang);
  const when = draft.slot ? slotLabel(draft.slot, lang) : null;
  return (
    <>
      <p>{t("If you say yes, the CA gets a one-page brief before the call:", "हाँ कहने पर CA को कॉल से पहले एक पेज का ब्रीफ़ मिलेगा:")}</p>
      <ul className="ca-share-list">
        <li>{t("Your payslip summary: month, salary, take-home and tax cut", "सैलरी स्लिप का सार: महीना, सैलरी, हाथ में आने वाली रकम और कटा टैक्स")}</li>
        <li>{t("What AprilSe's tax check found and already checked", "AprilSe की टैक्स जाँच में क्या मिला और क्या जाँचा गया")}</li>
        <li>{t("Your question and its topic", "आपका सवाल और उसका विषय")}</li>
        {draft.files.length > 0 && <li>{t("The names of the files you attached", "जोड़ी गई फ़ाइलों के नाम")}</li>}
        {draft.chatQuestions.length > 0 && <li>{t("The questions you asked in chat", "चैट में पूछे गए आपके सवाल")}</li>}
      </ul>
      <p className="small muted">
        {t(
          "Never your PAN, Aadhaar or bank details. Nothing is shared unless you say yes.",
          "आपका PAN, आधार या बैंक जानकारी कभी नहीं। आपकी हाँ के बिना कुछ भी साझा नहीं होता।",
        )}
      </p>
      {when && (
        <p className="ca-when">
          {t("Call (demo):", "कॉल (डेमो):")} <strong>{t(`${when.day} at ${when.time}`, `${when.day}, ${when.time}`)}</strong>
        </p>
      )}
      <div className="button-row ca-actions">
        <button
          type="button"
          className="primary"
          onClick={() => onDecide(true, { ...draft, step: "done", ref: caRef(persona, draft.slot, draft.description) })}
        >
          {t("Yes, share and book", "हाँ, साझा करें और बुक करें")}
        </button>
        <button type="button" className="ghost" onClick={() => onDecide(false, draft)}>
          {t("Not now", "अभी नहीं")}
        </button>
        <button type="button" className="link-button" onClick={() => setDraft((d) => ({ ...d, step: "time" }))}>
          {t("Back", "पीछे")}
        </button>
      </div>
    </>
  );
}

function DoneStep({ persona, draft, lang, onClose }: { persona: Persona; draft: CaDraft; lang: Lang; onClose: () => void }) {
  const t = pick(lang);
  const brief = useMemo(
    () =>
      caBrief(persona, paydaySummary(persona), {
        topic: draft.topic,
        description: draft.description,
        attachments: draft.files.map((f) => f.name),
        chatQuestions: draft.chatQuestions,
        slot: draft.slot,
        lang,
      }),
    [persona, draft, lang],
  );
  const when = draft.slot ? slotLabel(draft.slot, lang) : null;
  const whenText = when ? t(`${when.day} at ${when.time}`, `${when.day}, ${when.time}`) : "";

  return (
    <>
      <div className="ca-done" role="status">
        <span className="ca-done-icon" aria-hidden="true">
          <Icon name="check" />
        </span>
        <p className="small">
          {whenText && <strong>{whenText}</strong>} · {t("Ref", "संदर्भ")} {draft.ref ?? brief.ref}.{" "}
          {t("No real CA was booked; this shows what would happen.", "कोई असली CA बुक नहीं हुआ; यह सिर्फ़ दिखाता है कि आगे क्या होगा।")}
        </p>
      </div>
      <BriefDoc brief={brief} lang={lang} when={whenText} />
      <div className="button-row ca-actions">
        <button type="button" className="primary" onClick={() => window.print()}>
          {t("Download brief (PDF)", "ब्रीफ़ डाउनलोड करें (PDF)")}
        </button>
        <button type="button" className="ghost" onClick={onClose}>
          {t("Back to chat", "चैट पर वापस")}
        </button>
      </div>
      <p className="small muted">{t("In the print window, choose Save as PDF.", "प्रिंट विंडो में 'Save as PDF' चुनें।")}</p>
      {/* A copy for printing only: placed straight in the page body, so print shows the brief and nothing else. */}
      {typeof document !== "undefined" &&
        createPortal(
          <div className="ca-print" lang={lang}>
            <BriefDoc brief={brief} lang={lang} when={whenText} />
          </div>,
          document.body,
        )}
    </>
  );
}

/** The case brief as a clean one-page document. */
function BriefDoc({ brief, lang, when }: { brief: CaBrief; lang: Lang; when: string }) {
  const t = pick(lang);
  const rows = (list: { label: string; value: string }[]) => (
    <dl className="ca-brief-rows">
      {list.map((r) => (
        <div key={r.label}>
          <dt>{r.label}</dt>
          <dd>{r.value}</dd>
        </div>
      ))}
    </dl>
  );
  return (
    <article className="ca-brief" aria-label={brief.title} translate="no">
      <header className="ca-brief-head">
        <p className="ca-brief-brand">AprilSe</p>
        <h4 className="ca-brief-title">{brief.title}</h4>
        <p className="ca-brief-meta">
          {t("Ref", "संदर्भ")} {brief.ref}
          {when ? ` · ${t("Call", "कॉल")} ${when}` : ""}
        </p>
        <p className="ca-brief-demo">{brief.demoNote}</p>
      </header>
      <section className="ca-brief-first">
        <h5>{brief.headings.lookFirst}</h5>
        <ol>
          {brief.lookFirst.map((x) => (
            <li key={x}>{x}</li>
          ))}
        </ol>
      </section>
      <section>
        <h5>{brief.headings.about}</h5>
        {rows(brief.about)}
      </section>
      <section>
        <h5>{brief.headings.question}</h5>
        {rows(brief.question)}
      </section>
      <section>
        <h5>{brief.headings.checked}</h5>
        <ul>
          {brief.checked.map((x) => (
            <li key={x}>{x}</li>
          ))}
        </ul>
      </section>
      <section>
        <h5>{brief.headings.found}</h5>
        <ul>
          {brief.found.map((x, i) => (
            <li key={`${i}-${x}`}>{x}</li>
          ))}
        </ul>
      </section>
      <section>
        <h5>{brief.headings.chat}</h5>
        {brief.chatQuestions.length ? (
          <ul>
            {brief.chatQuestions.map((q, i) => (
              <li key={`${i}-${q}`}>{q}</li>
            ))}
          </ul>
        ) : (
          <p>{t("None", "कोई नहीं")}</p>
        )}
      </section>
      <p className="ca-brief-foot">{brief.footer}</p>
    </article>
  );
}
