"use client";
import { useEffect, useRef, useState } from "react";
import { SENSITIVE_REPLY, looksSensitive, suggestionsFor, topicOf } from "@/lib/answers";
import { MAX_TEXT, type AiReply, type ChatMessage, type FallbackReason } from "@/lib/api-types";
import type { Lang, Persona } from "@/lib/personas";
import { Icon } from "./Icon";
import { pick } from "./ui";

export type ChatEntry = ChatMessage & {
  source?: AiReply["source"];
  reason?: FallbackReason;
  mock?: boolean;
  /** Which suggested question a user message was about, so suggestions can move on. */
  topic?: string;
  /** The suggestions on screen when it was sent, so ones passed over make way for others. */
  shown?: string[];
  /** A "Book a call with a CA?" card, and whether it has been answered. */
  caAsk?: boolean;
  answered?: boolean;
};

export function sourceLabel(source: AiReply["source"] | undefined, reason: FallbackReason | undefined, lang: Lang) {
  const t = pick(lang);
  if (source === "ai") return t("Live AI · Gemini · numbers from AprilSe's tax check", "लाइव AI · Gemini · आँकड़े AprilSe की टैक्स जाँच से");
  if (reason === "number-check")
    return t("Pre-written answer (the AI's answer failed a number check)", "पहले से लिखा जवाब (AI का जवाब आँकड़ों की जाँच में फ़ेल हुआ)");
  return t("Pre-written answer (live AI unavailable)", "पहले से लिखा जवाब (लाइव AI उपलब्ध नहीं)");
}

export type Ask = {
  messages: ChatEntry[];
  busy: boolean;
  send: (text: string, chipId?: string) => void;
  talkToCa: () => void;
  answerCa: (yes: boolean) => void;
  reset: () => void;
};

/**
 * One conversation for the whole app, so any screen can ask a question ("ask about this")
 * and the chat page and the desktop chat panel show the same thread.
 */
export function useAsk(persona: Persona | null, lang: Lang): Ask {
  const [messages, setMessages] = useState<ChatEntry[]>([]);
  const [busy, setBusy] = useState(false);
  const latest = useRef<ChatEntry[]>([]);
  const busyRef = useRef(false);
  const t = pick(lang);

  const update = (fn: (m: ChatEntry[]) => ChatEntry[]) => {
    latest.current = fn(latest.current);
    setMessages(latest.current);
  };

  const send = async (text: string, chipId?: string) => {
    const q = text.trim().slice(0, MAX_TEXT);
    if (!q || busyRef.current || !persona) return;
    // Sensitive details never leave the phone.
    if (looksSensitive(q)) {
      update((m) => [
        ...m,
        { role: "user", text: t("[removed: looked like PAN, Aadhaar or an OTP]", "[हटाया गया: PAN, आधार या OTP जैसा लगा]"), mock: true },
        { role: "assistant", text: SENSITIVE_REPLY[lang], mock: true },
      ]);
      return;
    }
    const shown = suggestionsFor(persona, latest.current).map((c) => c.id);
    const userMsg: ChatEntry = { role: "user", text: q, topic: chipId ?? topicOf(q, persona), shown };
    const history = [...latest.current.filter((m) => !m.mock), userMsg].map(({ role, text }) => ({ role, text }));
    update((m) => [...m, userMsg]);
    busyRef.current = true;
    setBusy(true);
    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ payslip: persona.slip, lang, messages: history, chipId }),
      });
      if (!res.ok) throw new Error(String(res.status));
      const data = (await res.json()) as AiReply;
      update((m) => [...m, { role: "assistant", text: data.reply, source: data.source, reason: data.reason }]);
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

  // Talk to a CA asks first: nothing is shared unless the person says yes.
  const talkToCa = () => {
    if (latest.current.some((m) => m.caAsk && !m.answered)) return;
    update((m) => [
      ...m,
      { role: "user", text: t("Talk to a CA", "CA से बात करें"), mock: true },
      {
        role: "assistant",
        text: t(
          "Book a call with a CA? A CA calls you within a day. To help, AprilSe would share your payslip lines and its tax working with them, never your PAN or bank details.",
          "CA से कॉल बुक करें? एक CA एक दिन में कॉल करेगा। मदद के लिए AprilSe आपकी सैलरी स्लिप की लाइनें और टैक्स का हिसाब उनसे साझा करेगा, आपका PAN या बैंक जानकारी कभी नहीं।",
        ),
        mock: true,
        caAsk: true,
      },
    ]);
  };
  const answerCa = (yes: boolean) =>
    update((m) => [
      ...m.map((e) => (e.caAsk && !e.answered ? { ...e, answered: true } : e)),
      { role: "user", text: yes ? t("Yes, share and book", "हाँ, साझा करें और बुक करें") : t("Not now", "अभी नहीं"), mock: true },
      {
        role: "assistant",
        text: yes
          ? t(
              "Booked (mock, Phase 2): request CA-2041. A CA will call you within a day with your payslip and AprilSe's working in front of them.",
              "बुक हो गया (नमूना, Phase 2): अनुरोध CA-2041। एक CA एक दिन में आपकी सैलरी स्लिप और AprilSe के हिसाब के साथ कॉल करेगा।",
            )
          : t("No problem. Nothing was shared.", "कोई बात नहीं। कुछ भी साझा नहीं किया गया।"),
        mock: true,
      },
    ]);

  const reset = () => update(() => []);

  return { messages, busy, send, talkToCa, answerCa, reset };
}

export function Chat({ persona, lang, ask, inputId }: { persona: Persona; lang: Lang; ask: Ask; inputId: string }) {
  const t = pick(lang);
  const { messages, busy, send, talkToCa, answerCa } = ask;
  const chips = suggestionsFor(persona, messages);
  const [draft, setDraft] = useState("");
  const logRef = useRef<HTMLDivElement>(null);

  // New messages scroll the message list only, never the page, so the heading and typing box stay put.
  useEffect(() => {
    const log = logRef.current;
    if (messages.length && log) log.scrollTop = log.scrollHeight;
  }, [messages.length, busy]);

  return (
    <div className="chat">
      <div className="chat-head">
        <h2 className="greeting">{t("ask aprilse", "AprilSe से पूछें")}</h2>
        <button type="button" className="ghost small-button" onClick={talkToCa}>
          {t("Talk to a CA", "CA से बात करें")}
        </button>
      </div>

      <div className="chat-log" aria-live="polite" ref={logRef}>
        <div className="bubble bubble-ai">
          <p>
            {t(
              `Hi${persona.name ? ` ${persona.name}` : ""}. Ask me about your pay and tax. I use your payslip and AprilSe's tax check; I suggest, you decide.`,
              `नमस्ते${persona.name ? ` ${persona.name}` : ""}। अपनी सैलरी और टैक्स के बारे में पूछें। मैं आपकी सैलरी स्लिप और AprilSe की टैक्स जाँच से जवाब देता हूँ; सुझाव मेरा, फ़ैसला आपका।`,
            )}
          </p>
        </div>
        {messages.map((m, i) => (
          <div key={i} className={`bubble ${m.role === "user" ? "bubble-user" : "bubble-ai"}`}>
            <p>{m.text}</p>
            {m.caAsk && !m.answered && (
              <div className="button-row ca-choice">
                <button type="button" className="primary small-button" onClick={() => answerCa(true)}>
                  {t("Yes, share and book", "हाँ, साझा करें और बुक करें")}
                </button>
                <button type="button" className="ghost small-button" onClick={() => answerCa(false)}>
                  {t("Not now", "अभी नहीं")}
                </button>
              </div>
            )}
            {m.role === "assistant" && !m.mock && <p className="source">{sourceLabel(m.source, m.reason, lang)}</p>}
          </div>
        ))}
        {busy && (
          <div className="bubble bubble-ai typing" role="status">
            {t("AprilSe is thinking…", "AprilSe सोच रहा है…")}
          </div>
        )}
      </div>

      {chips.length > 0 && (
        <div className="chips" aria-label={t("Suggested questions", "सुझाए गए सवाल")}>
          {chips.map((c) => (
            <button key={c.id} type="button" className="chip" disabled={busy} onClick={() => send(c[lang], c.id)}>
              {c[lang]}
            </button>
          ))}
        </div>
      )}

      <form
        className="composer"
        onSubmit={(e) => {
          e.preventDefault();
          send(draft);
          setDraft("");
        }}
      >
        <label htmlFor={inputId} className="visually-hidden">
          {t("Your question", "आपका सवाल")}
        </label>
        <input
          id={inputId}
          value={draft}
          maxLength={MAX_TEXT}
          autoComplete="off"
          placeholder={t("Ask about your pay or tax", "सैलरी या टैक्स के बारे में पूछें")}
          onChange={(e) => setDraft(e.target.value)}
        />
        <button type="submit" className="primary send" disabled={busy || !draft.trim()} aria-label={t("Send", "भेजें")}>
          <Icon name="send" />
        </button>
      </form>
    </div>
  );
}
