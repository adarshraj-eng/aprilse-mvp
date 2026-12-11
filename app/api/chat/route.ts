import type { Content, Part } from "@google/genai";
import { NextResponse } from "next/server";
import { askGemini, cacheGet, cacheSet, cacheSources, clientIp, rateLimited, systemPrompt } from "@/lib/ai";
import { SENSITIVE_REPLY, attachmentFallback, fallbackAnswer, looksSensitive } from "@/lib/answers";
import {
  parseAttachments,
  parseLang,
  parseMessages,
  parsePersona,
  parseReplyLang,
  type AiReply,
  type FallbackReason,
} from "@/lib/api-types";
import { buildFacts, replyUnknownAmounts, whatIfFacts } from "@/lib/facts";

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
  const replyLang = parseReplyLang(body.replyLang);
  const attachments = parseAttachments(body.attachments);
  const chipId = typeof body.chipId === "string" && body.chipId.length <= 40 ? body.chipId : undefined;
  if (!persona || !lang || !messages || replyLang === null) {
    return NextResponse.json(
      { error: "Need a payslip, lang (en or hi), messages ending with a user message, and replyLang (optional) as one of the app's languages." },
      { status: 400 },
    );
  }
  if (!attachments) {
    return NextResponse.json({ error: "Attach at most 2 files: JPG, PNG, WEBP or HEIC photos, or PDFs, each under 3 MB." }, { status: 400 });
  }

  const question = messages[messages.length - 1].text;
  const files = attachments.length;
  // The pre-written answer. With files, it says plainly that reading them needs live AI.
  const fallback = (reason: FallbackReason) =>
    NextResponse.json<AiReply>({
      reply: files
        ? attachmentFallback(persona, question, lang, reason === "number-check" ? "unchecked" : "unavailable", chipId)
        : fallbackAnswer(persona, question, lang, chipId),
      source: "fallback",
      reason,
    });

  // Sensitive details are never sent to the AI.
  if (messages.some((m) => m.role === "user" && looksSensitive(m.text))) {
    return NextResponse.json<AiReply>({ reply: SENSITIVE_REPLY[lang], source: "fallback", reason: "sensitive" });
  }

  // A suggested question asked first gets the same answer every time, so keep it (with its sources).
  const cacheKey = chipId && messages.length === 1 && !files ? `chat:${persona.id}:${lang}:${replyLang ?? lang}:${chipId}` : null;
  const cached = cacheGet(cacheKey);
  if (cached) {
    const sources = cacheSources(cacheKey);
    return NextResponse.json<AiReply>({ reply: cached, source: "ai", ...(sources ? { sources } : {}) });
  }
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
  // Files go with the question they came with (the last one), just before its text, as inline data.
  if (files) {
    const inline: Part[] = attachments.map((a) => ({ inlineData: { mimeType: a.mimeType, data: a.data } }));
    const parts = contents[contents.length - 1].parts!;
    parts.splice(parts.length - 1, 0, ...inline);
  }

  // The chat may check general rules with Google Search; files take longer to read, so each try gets a little more time.
  const result = await askGemini(systemPrompt(facts, lang, { replyLang, search: true, attachments: files }), contents, {
    search: true,
    ...(files ? { perModelMs: 12_000 } : {}),
  });
  if ("error" in result) return fallback(result.error);

  // Amounts in the reply must come from the engine's facts, the employee's own words, the tax rules,
  // or a part of the reply a web source supports. Anything else gets the pre-written answer.
  const unknown = replyUnknownAmounts(result.text, { facts, userWords, grounded: result.grounded });
  if (unknown.length) {
    console.warn("Chat reply failed the number check:", unknown);
    return fallback("number-check");
  }
  cacheSet(cacheKey, result.text, result.sources);
  return NextResponse.json<AiReply>({ reply: result.text, source: "ai", ...(result.sources.length ? { sources: result.sources } : {}) });
}
