import type { Content, Part } from "@google/genai";
import { NextResponse } from "next/server";
import { askGemini, cacheExtra, cacheGet, cacheSet, cacheSources, clientIp, rateLimited, systemPrompt } from "@/lib/ai";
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
import { placesFor, splitTrailer } from "@/lib/places";
import { refOf, ruleById, ruleFacts, rulesFor } from "@/lib/rulebook";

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

  const started = Date.now();
  const question = messages[messages.length - 1].text;
  const files = attachments.length;
  // Where in the app to see this, for the pre-written answers; the AI can add its own picks.
  const places = placesFor(persona, question, chipId);
  // The rules that match the question: the AI reads them first, and names the ones it used.
  const matched = rulesFor(question);
  // The pre-written answer. With files, it says plainly that reading them needs live AI.
  const fallback = (reason: FallbackReason) =>
    NextResponse.json<AiReply>({
      reply: files
        ? attachmentFallback(persona, question, lang, reason === "number-check" ? "unchecked" : "unavailable", chipId)
        : fallbackAnswer(persona, question, lang, chipId),
      source: "fallback",
      reason,
      ...(places.length ? { places } : {}),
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
    return NextResponse.json<AiReply>({ reply: cached, source: "ai", ...(sources ? { sources } : {}), ...cacheExtra(cacheKey) });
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
    // A short reply ("yes, tell me more") carries no topic of its own, so the question before it counts too.
    ruleFacts(matched.length ? matched : rulesFor(userTexts.slice(-2).join("\n"))),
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
  // When the rulebook already covers the question there's nothing to look up, so the answer comes faster.
  const search = !matched.length;
  let result = await askGemini(systemPrompt(facts, lang, { replyLang, search, attachments: files, trailer: true }), contents, {
    search,
    ...(files ? { perModelMs: 12_000 } : {}),
  });
  if ("error" in result) return fallback(result.error);

  // Amounts in the reply must come from the engine's facts, the employee's own words, the tax rules,
  // or a part of the reply a web source supports. If not, the AI gets one more try without them
  // (often a general question answered with a made-up example amount), then the pre-written answer.
  let said = splitTrailer(result.text);
  let unknown = replyUnknownAmounts(said.text, { facts, userWords, grounded: result.grounded });
  if (unknown.length) {
    console.warn("Chat reply failed the number check:", unknown);
    const left = 27_000 - (Date.now() - started);
    if (left > 5_000) {
      const retry = `${systemPrompt(facts, lang, { replyLang, attachments: files, trailer: true })}

Your last answer used rupee amounts AprilSe can't check (${unknown.map((n) => `₹${n.toLocaleString("en-IN")}`).join(", ")}). Answer again without them: describe sizes in words, as months of expenses or as percentages, and use only amounts from FACTS or the employee's own words.`;
      const again = await askGemini(retry, contents, { timeoutMs: left - 1_000, perModelMs: Math.min(8_000, left - 1_000) });
      const second = "error" in again ? null : splitTrailer(again.text);
      if (!("error" in again) && second && !replyUnknownAmounts(second.text, { facts, userWords }).length) {
        result = again;
        said = second;
        unknown = [];
      }
    }
    if (unknown.length) return fallback("number-check");
  }
  if (!said.text) return fallback("blocked");
  // A follow-up may only name amounts AprilSe can check, like the answer itself.
  const options = said.options.filter((o) => !replyUnknownAmounts(o, { facts, userWords }).length);
  // Only rules that exist can be named.
  const rules = said.rules.map(ruleById).filter((r) => r !== null).map(refOf);
  const show = placesFor(persona, question, chipId, said.places).filter((id) => id !== "rules" || !rules.length); // the named rules already open the rulebook
  const extra = { ...(options.length ? { options } : {}), ...(show.length ? { places: show } : {}), ...(rules.length ? { rules } : {}) };
  cacheSet(cacheKey, said.text, result.sources, extra);
  return NextResponse.json<AiReply>({ reply: said.text, source: "ai", ...(result.sources.length ? { sources: result.sources } : {}), ...extra });
}
