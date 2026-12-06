import { NextResponse } from "next/server";
import { MODEL } from "@/lib/ai";

export const dynamic = "force-dynamic";

/** Says whether live AI is switched on (a key is set), without revealing the key. */
export function GET() {
  return NextResponse.json({ ok: true, ai: Boolean(process.env.GEMINI_API_KEY), model: MODEL });
}
