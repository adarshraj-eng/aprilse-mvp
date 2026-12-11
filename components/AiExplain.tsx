"use client";
import { useEffect, useState } from "react";
import type { AiReply } from "@/lib/api-types";
import type { UiLang } from "@/lib/langs";
import type { Lang, Persona } from "@/lib/personas";
import { sourceLabel } from "./Chat";
import { pick } from "./ui";

// Answers are kept for the session so switching tabs doesn't ask the AI again.
const cache = new Map<string, AiReply>();

/** "AprilSe explains": live AI explanation of the payslip, with the pre-written one as fallback. */
export function AiExplain({ persona, lang, fallback, replyLang }: { persona: Persona; lang: Lang; fallback: string; replyLang?: UiLang }) {
  const t = pick(lang);
  const key = `${persona.id}-${replyLang ?? lang}`;
  const [result, setResult] = useState<{ key: string; reply: AiReply } | null>(null);

  useEffect(() => {
    if (cache.has(key)) return;
    let cancelled = false;
    fetch("/api/explain", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ payslip: persona.slip, lang, replyLang }),
    })
      .then((r) => (r.ok ? (r.json() as Promise<AiReply>) : Promise.reject(r.status)))
      .catch((): AiReply => ({ reply: fallback, source: "fallback", reason: "failed" }))
      .then((reply) => {
        cache.set(key, reply);
        if (!cancelled) setResult({ key, reply });
      });
    return () => {
      cancelled = true;
    };
  }, [key, persona.slip, lang, replyLang, fallback]);

  const reply = cache.get(key) ?? (result?.key === key ? result.reply : null);

  return (
    <section className="card explain" aria-label={t("AprilSe explains", "AprilSe समझाता है")} aria-busy={!reply}>
      <p className="eyebrow">{t("AprilSe explains", "AprilSe समझाता है")}</p>
      {reply ? (
        <>
          <p translate={reply.source === "ai" ? "no" : undefined}>{reply.reply}</p>
          <p className={`source source-${reply.source}`}>{sourceLabel(reply.source, reply.reason, lang)}</p>
        </>
      ) : (
        <p className="typing">{t("Reading your payslip…", "आपकी सैलरी स्लिप पढ़ रहा है…")}</p>
      )}
    </section>
  );
}
