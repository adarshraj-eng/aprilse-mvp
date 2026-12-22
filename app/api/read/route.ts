// Reads payslip photos, scans and unusual layouts with AI. Nothing is stored or logged:
// the file goes to Gemini once, and only the payslip lines come back.
import type { Part } from "@google/genai";
import { NextResponse } from "next/server";
import { askGeminiJson, clientIp, rateLimited } from "@/lib/ai";
import { READ_PROMPT, READ_SCHEMA, maskForAi, slipFromAi } from "@/lib/ai-read";
import type { PayslipRead } from "@/lib/payslip";

export const maxDuration = 60;

const FILE_TYPES = ["image/jpeg", "image/png", "image/webp", "image/heic", "image/heif", "application/pdf"];
/** About 3 MB of file once base64 is decoded, under the hosting limit for one request. */
const MAX_BASE64 = 4_000_000;

export type ReadReply = { slips: PayslipRead[] } | { error: string };

export async function POST(req: Request) {
  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json<ReadReply>({ error: "Send JSON." }, { status: 400 });
  }

  let parts: Part[];
  if (body.kind === "file") {
    const mimeType = typeof body.mimeType === "string" ? body.mimeType : "";
    const data = typeof body.data === "string" ? body.data : "";
    if (!FILE_TYPES.includes(mimeType) || !data || data.length > MAX_BASE64 || !/^[A-Za-z0-9+/=]+$/.test(data))
      return NextResponse.json<ReadReply>({ error: "Send a JPG, PNG, WEBP or HEIC photo, or a PDF, under 3 MB." }, { status: 400 });
    parts = [{ inlineData: { mimeType, data } }, { text: "Read the payslip or payslips in this file." }];
  } else if (body.kind === "text") {
    const text = typeof body.text === "string" ? maskForAi(body.text) : "";
    if (text.trim().length < 20) return NextResponse.json<ReadReply>({ error: "No payslip text was sent." }, { status: 400 });
    parts = [{ text: `Read the payslip or payslips in this text, copied from a PDF or Word file:\n\n${text}` }];
  } else {
    return NextResponse.json<ReadReply>({ error: "Send a file or text." }, { status: 400 });
  }

  // Counted apart from the chat, with more room: a whole class or office can share one internet address.
  if (rateLimited(`read:${clientIp(req)}`, 80))
    return NextResponse.json<ReadReply>({ error: "Too many files in a few minutes. Wait a little and try again." }, { status: 429 });

  const slipsIn = (data: unknown) => {
    const list = (data as { payslips?: unknown[] })?.payslips;
    return (Array.isArray(list) ? list.slice(0, 24) : []).map(slipFromAi).filter((s): s is PayslipRead => s !== null);
  };
  // The lines must add up to the net pay on the slip. If they don't, a second model reads it too.
  const result = await askGeminiJson(READ_PROMPT, parts, READ_SCHEMA, {
    good: (data) => {
      const found = slipsIn(data);
      return found.length > 0 && found.every((s) => s.check?.ok || s.check?.netPrinted == null);
    },
  });
  if ("error" in result) {
    const why =
      result.error === "no-key"
        ? "Reading photos and scans needs the AI, which isn't set up here."
        : result.error === "timeout"
          ? "The AI took too long to read this file. Try again, or upload a clearer or smaller file."
          : "The AI couldn't read this file just now. Try again in a minute.";
    return NextResponse.json<ReadReply>({ error: why }, { status: 503 });
  }

  return NextResponse.json<ReadReply>({ slips: slipsIn(result.data) });
}
