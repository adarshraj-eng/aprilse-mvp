import { ThinkingLevel } from "@google/genai";
import { NextResponse } from "next/server";
import { askGemini, cacheGet, cacheSet, clientIp, rateLimited, systemPrompt } from "@/lib/ai";
import { parseLang, parsePersona, parseReplyLang, type AiReply, type FallbackReason } from "@/lib/api-types";
import { payslipExplanation } from "@/lib/explain";
import { buildFacts, unknownAmounts } from "@/lib/facts";
import { paydaySummary } from "@/lib/payday";

export const maxDuration = 30;

const ASK = {
  en: "Explain my payslip for this month in 2 or 3 short sentences: my take-home, what the deductions are, and whether the income tax cut looks right.",
  hi: "मेरी इस महीने की सैलरी स्लिप 2 या 3 छोटे वाक्यों में समझाइए: हाथ में कितना आया, कटौतियाँ क्या हैं, और आयकर सही कटा है या नहीं।",
};

export async function POST(req: Request) {
  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Send JSON." }, { status: 400 });
  }
  const persona = parsePersona(body.payslip);
  const lang = parseLang(body.lang);
  const replyLang = parseReplyLang(body.replyLang);
  if (!persona || !lang || replyLang === null) {
    return NextResponse.json({ error: "Need a payslip, lang (en or hi) and replyLang (optional) as one of the app's languages." }, { status: 400 });
  }

  const fallback = (reason: FallbackReason) =>
    NextResponse.json<AiReply>({
      reply: payslipExplanation(persona, paydaySummary(persona), lang),
      source: "fallback",
      reason,
    });
  // The explanation depends only on the person and language, so it is asked for once.
  const cacheKey = `explain:${persona.id}:${lang}:${replyLang ?? lang}`;
  const cached = cacheGet(cacheKey);
  if (cached) return NextResponse.json<AiReply>({ reply: cached, source: "ai" });
  if (rateLimited(clientIp(req))) return fallback("rate-limit");

  const facts = buildFacts(persona);
  // A plain explanation needs little reasoning, so minimal thinking keeps it fast.
  const result = await askGemini(systemPrompt(facts, lang, { replyLang }), [{ role: "user", parts: [{ text: ASK[lang] }] }], {
    thinking: ThinkingLevel.MINIMAL,
  });
  if ("error" in result) return fallback(result.error);

  const unknown = unknownAmounts(result.text, facts);
  if (unknown.length) {
    console.warn("Explanation failed the number check:", unknown);
    return fallback("number-check");
  }
  cacheSet(cacheKey, result.text);
  return NextResponse.json<AiReply>({ reply: result.text, source: "ai" });
}
