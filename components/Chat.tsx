"use client";
import { useContext, useEffect, useRef, useState } from "react";
import { ATTACHMENT_ONLY, SENSITIVE_REPLY, looksSensitive, suggestionsFor, topicOf } from "@/lib/answers";
import {
  MAX_ATTACHMENTS,
  MAX_TEXT,
  type AiReply,
  type ChatAttachment,
  type ChatMessage,
  type FallbackReason,
  type Source,
} from "@/lib/api-types";
import { demoSlots, prefillDescription, slotLabel, suggestTopic, type CaDraft } from "@/lib/ca-brief";
import type { UiLang } from "@/lib/langs";
import { paydaySummary } from "@/lib/payday";
import type { Lang, Persona } from "@/lib/personas";
import { PLACES, type Place, type PlaceId } from "@/lib/places";
import type { RuleRef } from "@/lib/rulebook";
import { AttachButton, AttachmentPills, CaFlow, addAttachments } from "./CaFlow";
import { Icon } from "./Icon";
import { RuleContext, pick } from "./ui";
import "./chat-extra.css";

export type ChatEntry = ChatMessage & {
  source?: AiReply["source"];
  reason?: FallbackReason;
  mock?: boolean;
  /** Which suggested question a user message was about, so suggestions can move on. */
  topic?: string;
  /** The suggestions on screen when it was sent, so ones passed over make way for others. */
  shown?: string[];
  /** Web pages Google Search used for a live AI answer. */
  sources?: Source[];
  /** Follow-ups to tap, under the latest answer. */
  options?: string[];
  /** Where in the app to see what the answer says. */
  places?: PlaceId[];
  /** The rules the answer relies on. */
  rules?: RuleRef[];
  /** Names of files sent with a user message. */
  files?: string[];
  /** A (demo) CA booking, so its case brief can be opened again from the chat. */
  booking?: CaDraft;
};

export function sourceLabel(source: AiReply["source"] | undefined, reason: FallbackReason | undefined, lang: Lang, searched = false) {
  const t = pick(lang);
  if (source === "ai")
    return searched
      ? t("Live AI · Gemini · rules checked with Google Search · numbers from AprilSe's tax check", "लाइव AI · Gemini · नियम Google Search से जाँचे · आँकड़े AprilSe की टैक्स जाँच से")
      : t("Live AI · Gemini · numbers from AprilSe's tax check", "लाइव AI · Gemini · आँकड़े AprilSe की टैक्स जाँच से");
  if (reason === "number-check")
    return t("Pre-written answer (the AI's answer failed a number check)", "पहले से लिखा जवाब (AI का जवाब आँकड़ों की जाँच में फ़ेल हुआ)");
  return t("Pre-written answer (live AI unavailable)", "पहले से लिखा जवाब (लाइव AI उपलब्ध नहीं)");
}

export type Ask = {
  messages: ChatEntry[];
  busy: boolean;
  /** Sends a question, with any attached files (screenshots, photos, PDFs). */
  send: (text: string, chipId?: string, files?: ChatAttachment[]) => void;
  /** The Talk to a CA flow, while it is open. */
  ca: CaDraft | null;
  talkToCa: () => void;
  updateCa: (fn: (d: CaDraft) => CaDraft) => void;
  /** Yes: the (demo) call is booked and the brief shown. No: the flow closes, nothing shared. */
  finishCa: (yes: boolean, d: CaDraft) => void;
  /** Opens a booking's case brief again. */
  viewBrief: (d: CaDraft) => void;
  closeCa: () => void;
  reset: () => void;
};

const isAttachOnly = (q: string) => q === ATTACHMENT_ONLY.en || q === ATTACHMENT_ONLY.hi;

/**
 * One conversation for the whole app, so any screen can ask a question ("ask about this")
 * and the chat page and the desktop chat panel show the same thread.
 * `lang` picks the pre-written answers (English or Hindi); `replyLang`, when given, is the
 * language live AI answers in (any of the app's languages).
 */
export function useAsk(persona: Persona | null, lang: Lang, replyLang?: UiLang): Ask {
  const [messages, setMessages] = useState<ChatEntry[]>([]);
  const [busy, setBusy] = useState(false);
  const [ca, setCa] = useState<CaDraft | null>(null);
  const latest = useRef<ChatEntry[]>([]);
  const busyRef = useRef(false);
  const t = pick(lang);

  const update = (fn: (m: ChatEntry[]) => ChatEntry[]) => {
    latest.current = fn(latest.current);
    setMessages(latest.current);
  };

  const send = async (text: string, chipId?: string, files: ChatAttachment[] = []) => {
    const q = text.trim().slice(0, MAX_TEXT) || (files.length ? ATTACHMENT_ONLY[lang] : "");
    if (!q || busyRef.current || !persona) return;
    // Sensitive details never leave the phone (and nor do files sent with them).
    if (looksSensitive(q)) {
      update((m) => [
        ...m,
        { role: "user", text: t("[removed: looked like PAN, Aadhaar or an OTP]", "[हटाया गया: PAN, आधार या OTP जैसा लगा]"), mock: true },
        { role: "assistant", text: SENSITIVE_REPLY[lang], mock: true },
      ]);
      return;
    }
    const shown = suggestionsFor(persona, latest.current).map((c) => c.id);
    const userMsg: ChatEntry = {
      role: "user",
      text: q,
      topic: chipId ?? topicOf(q, persona),
      shown,
      ...(files.length ? { files: files.map((f) => f.name) } : {}),
    };
    const history = [...latest.current.filter((m) => !m.mock), userMsg].map(({ role, text }) => ({ role, text }));
    update((m) => [...m, userMsg]);
    busyRef.current = true;
    setBusy(true);
    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          payslip: persona.slip,
          lang,
          ...(replyLang ? { replyLang } : {}),
          messages: history,
          chipId,
          ...(files.length ? { attachments: files } : {}),
        }),
      });
      if (files.length && (res.status === 400 || res.status === 413)) {
        update((m) => [
          ...m,
          {
            role: "assistant",
            text: t(
              "Those files couldn't be sent. Attach up to 2 photos, screenshots or PDFs, each under 3 MB, and try again.",
              "ये फ़ाइलें भेजी नहीं जा सकीं। ज़्यादा से ज़्यादा 2 फ़ोटो, स्क्रीनशॉट या PDF जोड़ें, हर एक 3 MB से छोटी, और फिर कोशिश करें।",
            ),
            source: "fallback",
            reason: "failed",
          },
        ]);
        return;
      }
      if (!res.ok) throw new Error(String(res.status));
      const data = (await res.json()) as AiReply;
      update((m) => [
        ...m,
        { role: "assistant", text: data.reply, source: data.source, reason: data.reason, ...(data.sources?.length ? { sources: data.sources } : {}), ...(data.options?.length ? { options: data.options } : {}), ...(data.places?.length ? { places: data.places } : {}), ...(data.rules?.length ? { rules: data.rules } : {}) },
      ]);
    } catch {
      update((m) => [
        ...m,
        {
          role: "assistant",
          text: t("I couldn't connect just now. Please try again.", "अभी कनेक्ट नहीं हो पाया। कृपया दोबारा कोशिश करें।"),
          source: "fallback",
          reason: "failed",
        },
      ]);
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  };

  // Talk to a CA opens a guided flow, filled in from the chat so far. Nothing is shared unless the person says yes.
  const talkToCa = () => {
    if (!persona) return;
    const asked = latest.current.filter((m) => m.role === "user" && !m.mock);
    const questions = asked.map((m) => m.text).filter((q) => !isAttachOnly(q));
    const description = prefillDescription(questions);
    setCa({
      step: "need",
      topic: suggestTopic(
        paydaySummary(persona),
        asked.map((m) => m.topic),
      ),
      description,
      prefilled: Boolean(description),
      files: [],
      slots: demoSlots(new Date()),
      slot: null,
      chatQuestions: questions,
    });
  };

  const finishCa = (yes: boolean, d: CaDraft) => {
    const asked = { role: "user" as const, text: t("Talk to a CA", "CA से बात करें"), mock: true };
    if (!yes) {
      setCa(null);
      update((m) => [
        ...m,
        asked,
        {
          role: "assistant",
          text: t("No problem. Nothing was shared and no call was booked.", "कोई बात नहीं। कुछ भी साझा नहीं हुआ और कोई कॉल बुक नहीं हुई।"),
          mock: true,
        },
      ]);
      return;
    }
    setCa(d);
    const when = d.slot ? slotLabel(d.slot, lang) : null;
    update((m) => [
      ...m,
      asked,
      {
        role: "assistant",
        text: t(
          `Booked (demo)${when ? `: ${when.day} at ${when.time}` : ""}, ref ${d.ref}. The CA would get your case brief before the call. No real CA was booked.`,
          `बुक हो गया (डेमो)${when ? `: ${when.day}, ${when.time}` : ""}, संदर्भ ${d.ref}। CA को कॉल से पहले आपका केस ब्रीफ़ मिलेगा। कोई असली CA बुक नहीं हुआ।`,
        ),
        mock: true,
        booking: d,
      },
    ]);
  };

  const updateCa = (fn: (d: CaDraft) => CaDraft) => setCa((c) => (c ? fn(c) : c));
  const viewBrief = (d: CaDraft) => setCa(d);
  const closeCa = () => setCa(null);

  const reset = () => {
    update(() => []);
    setCa(null);
  };

  return { messages, busy, send, ca, talkToCa, updateCa, finishCa, viewBrief, closeCa, reset };
}

type W = { en: string; hi: string };

/** "See it in the app": opens the screen, at the section, that shows what the answer said. */
function PlaceCards({ ids, lang, onOpen }: { ids: PlaceId[]; lang: Lang; onOpen: (p: Place) => void }) {
  const t = pick(lang);
  return (
    <div className="places" role="group" aria-label={t("See it in the app", "ऐप में देखें")}>
      {ids.map((id) => {
        const p = PLACES[id];
        return (
          <button key={id} type="button" className="place" onClick={() => onOpen(p)}>
            <span className="place-icon">
              <Icon name={p.icon} size={18} />
            </span>
            <span className="place-text">
              <b>{p.title[lang]}</b>
              <span>{p.sub[lang]}</span>
            </span>
            <Icon name="next" size={18} />
          </button>
        );
      })}
    </div>
  );
}

export function Chat({ persona, lang, ask, inputId, onOpen }: { persona: Persona; lang: Lang; ask: Ask; inputId: string; onOpen?: (p: Place) => void }) {
  const t = pick(lang);
  const { messages, busy, send, ca } = ask;
  const openRule = useContext(RuleContext);
  const chips = suggestionsFor(persona, messages);
  const last = messages[messages.length - 1];
  // The live AI's own follow-ups come first; the payslip's questions fill in when there are none.
  const options = last?.role === "assistant" && last.options?.length ? last.options : null;
  const openPlace = (p: Place) => (p.screen === "ca" ? ask.talkToCa() : onOpen?.(p));
  const [draft, setDraft] = useState("");
  const [files, setFiles] = useState<ChatAttachment[]>([]);
  const [attachError, setAttachError] = useState<W | null>(null);
  const [attaching, setAttaching] = useState(false);
  const logRef = useRef<HTMLDivElement>(null);
  const noteId = `${inputId}-attach-note`;
  const caOpen = Boolean(ca);

  // New messages scroll the message list only, never the page, so the heading and typing box stay put.
  useEffect(() => {
    const log = logRef.current;
    if (messages.length && log) log.scrollTop = log.scrollHeight;
  }, [messages.length, busy, caOpen]);

  const pickFiles = async (list: File[]) => {
    setAttaching(true);
    setAttachError(null);
    const r = await addAttachments(files, list);
    setFiles(r.files);
    setAttachError(r.error);
    setAttaching(false);
  };

  return (
    <div className="chat">
      <div className="chat-head">
        <h2 className="greeting">{ca ? t("Talk to a CA", "CA से बात करें") : t("Ask AprilSe", "AprilSe से पूछें")}</h2>
        {ca ? (
          <button type="button" className="ghost small-button" onClick={ask.closeCa}>
            {t("Back to chat", "चैट पर वापस")}
          </button>
        ) : (
          <button type="button" className="ghost small-button" onClick={ask.talkToCa}>
            {t("Talk to a CA", "CA से बात करें")}
          </button>
        )}
      </div>

      {ca ? (
        <CaFlow persona={persona} lang={lang} draft={ca} setDraft={ask.updateCa} onClose={ask.closeCa} onDecide={ask.finishCa} />
      ) : (
        <>
          <div className="chat-log" aria-live="polite" ref={logRef}>
            <div className="bubble bubble-ai">
              <p>
                {t(
                  `Hi${persona.name ? ` ${persona.name}` : ""}. Ask me about your pay and tax. I use your payslip and AprilSe's tax check; I suggest, you decide. You can also attach a screenshot or PDF.`,
                  `नमस्ते${persona.name ? ` ${persona.name}` : ""}। अपनी सैलरी और टैक्स के बारे में पूछें। मैं आपकी सैलरी स्लिप और AprilSe की टैक्स जाँच से जवाब देता हूँ; सुझाव मेरा, फ़ैसला आपका। आप स्क्रीनशॉट या PDF भी जोड़ सकते हैं।`,
                )}
              </p>
            </div>
            {messages.map((m, i) => {
              const links = (m.sources ?? []).filter((s) => /^https:\/\//i.test(s.url));
              return (
                <div key={i} className={`bubble ${m.role === "user" ? "bubble-user" : "bubble-ai"}`}>
                  <p>{m.text}</p>
                  {m.files?.length ? (
                    <ul className="bubble-files" aria-label={t("Attached files", "जोड़ी गई फ़ाइलें")}>
                      {m.files.map((n, j) => (
                        <li key={`${j}-${n}`}>
                          <Icon name="files" size={14} />
                          <span>{n}</span>
                        </li>
                      ))}
                    </ul>
                  ) : null}
                  {m.booking && (
                    <button type="button" className="link-button" onClick={() => ask.viewBrief(m.booking!)}>
                      {t("View the case brief", "केस ब्रीफ़ देखें")}
                    </button>
                  )}
                  {m.role === "assistant" && m.rules?.length && openRule ? (
                    <div className="rule-chips">
                      {m.rules.map((r) => (
                        <button key={r.id} type="button" className="rule-chip" translate="no" onClick={() => openRule(r.id)}>
                          <Icon name="doc" size={16} />
                          <span>
                            {r.title[lang]}
                            {r.ref && <small>{r.ref}</small>}
                          </span>
                        </button>
                      ))}
                    </div>
                  ) : null}
                  {m.role === "assistant" && m.places?.length && onOpen ? <PlaceCards ids={m.places} lang={lang} onOpen={openPlace} /> : null}
                  {m.role === "assistant" && links.length > 0 && (
                    <div className="sources">
                      <p className="sources-label">{t("Sources", "स्रोत")}</p>
                      <ul>
                        {links.map((s) => (
                          <li key={s.url}>
                            <a href={s.url} target="_blank" rel="noopener noreferrer">
                              {s.title}
                            </a>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                  {m.role === "assistant" && !m.mock && <p className="source">{sourceLabel(m.source, m.reason, lang, links.length > 0)}</p>}
                </div>
              );
            })}
            {busy && (
              <div className="bubble bubble-ai typing" role="status">
                {t("AprilSe is thinking…", "AprilSe सोच रहा है…")}
              </div>
            )}
          </div>

          {options && !busy ? (
            <div className="chips" aria-label={t("Tap to reply", "जवाब देने के लिए टैप करें")}>
              {options.map((o) => (
                <button key={o} type="button" className="chip" onClick={() => send(o)}>
                  {o}
                </button>
              ))}
            </div>
          ) : chips.length > 0 && (
            <div className="chips" aria-label={t("Suggested questions", "सुझाए गए सवाल")}>
              {chips.map((c) => (
                <button key={c.id} type="button" className="chip" disabled={busy} onClick={() => send(c[lang], c.id)}>
                  {c[lang]}
                </button>
              ))}
            </div>
          )}

          {(files.length > 0 || attachError) && (
            <div className="attach-tray">
              {files.length > 0 && <AttachmentPills files={files} lang={lang} onRemove={(i) => setFiles((f) => f.filter((_, j) => j !== i))} />}
              {files.length > 0 && (
                <p className="attach-note" id={noteId}>
                  {t("Files go to Google Gemini to be read. Hide PAN and Aadhaar first.", "फ़ाइलें पढ़ने के लिए Google Gemini को जाती हैं। पहले PAN और आधार छिपा दें।")}
                </p>
              )}
              {attachError && (
                <p className="attach-error" role="alert">
                  {attachError[lang]}
                </p>
              )}
            </div>
          )}

          <form
            className="composer"
            onSubmit={(e) => {
              e.preventDefault();
              if (busy || attaching || (!draft.trim() && !files.length)) return;
              send(draft, undefined, files);
              setDraft("");
              setFiles([]);
              setAttachError(null);
            }}
          >
            <AttachButton
              lang={lang}
              disabled={busy || attaching || files.length >= MAX_ATTACHMENTS}
              onFiles={pickFiles}
              describedBy={files.length ? noteId : undefined}
            />
            <label htmlFor={inputId} className="visually-hidden">
              {t("Your question", "आपका सवाल")}
            </label>
            <input
              id={inputId}
              value={draft}
              maxLength={MAX_TEXT}
              autoComplete="off"
              placeholder={
                files.length
                  ? t("Add your question about the file", "फ़ाइल के बारे में अपना सवाल लिखें")
                  : t("Ask about your pay or tax", "सैलरी या टैक्स के बारे में पूछें")
              }
              onChange={(e) => setDraft(e.target.value)}
            />
            <button
              type="submit"
              className="primary send"
              disabled={busy || attaching || (!draft.trim() && !files.length)}
              aria-label={t("Send", "भेजें")}
            >
              <Icon name="send" />
            </button>
          </form>
        </>
      )}
    </div>
  );
}
