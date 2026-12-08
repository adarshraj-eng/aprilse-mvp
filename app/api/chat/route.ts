import type { Content } from "@google/genai";
import { NextResponse } from "next/server";
import { askGemini, cacheGet, cacheSet, clientIp, rateLimited, systemPrompt } from "@/lib/ai";
import { SENSITIVE_REPLY, fallbackAnswer, looksSensitive } from "@/lib/answers";
import { parseLang, parseMessages, parsePersona, type AiReply, type FallbackReason } from "@/lib/api-types";
import { buildFacts, unknownAmounts, whatIfFacts } from "@/lib/facts";

export const maxDuration = 30;

export async function POST(req: Request) {
  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Send JSON." }, { status: 400 });
  }
  const persona = parsePersona(body.payslip);
  const lang = parseLang(body.lang);
  const messages = parseMessages(body.messages);
  const chipId = typeof body.chipId === "string" && body.chipId.length <= 40 ? body.chipId : undefined;
  if (!persona || !lang || !messages) {
    return NextResponse.json({ error: "Need a payslip, lang (en or hi) and messages ending with a user message." }, { status: 400 });
  }

  const question = messages[messages.length - 1].text;
  const fallback = (reason: FallbackReason) =>
    NextResponse.json<AiReply>({ reply: fallbackAnswer(persona, question, lang, chipId), source: "fallback", reason });

  // Sensitive details are never sent to the AI.
  if (messages.some((m) => m.role === "user" && looksSensitive(m.text))) {
    return NextResponse.json<AiReply>({ reply: SENSITIVE_REPLY[lang], source: "fallback", reason: "sensitive" });
  }

  // A suggested question asked first gets the same answer every time, so keep it.
  const cacheKey = chipId && messages.length === 1 ? `chat:${persona.id}:${lang}:${chipId}` : null;
  const cached = cacheGet(cacheKey);
  if (cached) return NextResponse.json<AiReply>({ reply: cached, source: "ai" });
  if (rateLimited(clientIp(req))) return fallback("rate-limit");

  // Facts: the payslip and engine results, plus engine results for any salary the employee asks about.
  const userTexts = messages.filter((m) => m.role === "user").map((m) => m.text);
  const userWords = userTexts.join("\n");
  // What the employee asks now comes first, so earlier what-ifs in the chat can't crowd it out.
  const facts = [
    buildFacts(persona),
    whatIfFacts(persona, question, "asked just now"),
    whatIfFacts(persona, userTexts.slice(0, -1).join("\n"), "asked earlier in this chat"),
  ]
    .filter(Boolean)
    .join("\n");

  // Gemini takes alternating user and model turns, so merge any back-to-back messages.
  const contents: Content[] = [];
  for (const m of messages) {
    const role = m.role === "assistant" ? "model" : "user";
    const last = contents[contents.length - 1];
    if (last?.role === role) last.parts!.push({ text: m.text });
    else contents.push({ role, parts: [{ text: m.text }] });
  }
  const result = await askGemini(systemPrompt(facts, lang), contents);
  if ("error" in result) return fallback(result.error);

  // The AI may only quote amounts from the engine's facts or the employee's own words.
  const unknown = unknownAmounts(result.text, facts, userWords);
  if (unknown.length) {
    console.warn("Chat reply failed the number check:", unknown);
    return fallback("number-check");
  }
  cacheSet(cacheKey, result.text);
  return NextResponse.json<AiReply>({ reply: result.text, source: "ai" });
}
