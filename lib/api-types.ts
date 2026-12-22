import { regularMonthly, type DedKey, type EarnKey, type PayslipRead, type SlipLine } from "./payslip";
import { isUiLang, type UiLang } from "./langs";
import type { PlaceId } from "./places";
import type { RuleRef } from "./rulebook";
import { cleanText, personaFromSlip, type Lang, type Persona } from "./personas";

export type FallbackReason =
  | "no-key"
  | "failed"
  | "blocked"
  | "timeout"
  | "number-check"
  | "sensitive"
  | "rate-limit";

/** A web page Google Search found for a live AI answer, shown under it as a small link. */
export type Source = { title: string; url: string };

export type AiReply = { reply: string; source: "ai" | "fallback"; reason?: FallbackReason; sources?: Source[]; /** Follow-ups the person can tap. */ options?: string[]; /** Where in the app to see it. */ places?: PlaceId[]; /** Rules from the rulebook the answer used. */ rules?: RuleRef[] };

export type ChatMessage = { role: "user" | "assistant"; text: string };

export const MAX_MESSAGES = 12;
export const MAX_TEXT = 600;

/** A screenshot, photo or PDF sent with a chat question, as base64, for Gemini to read. */
export type ChatAttachment = { name: string; mimeType: string; data: string };

export const MAX_ATTACHMENTS = 2;
/** Each file, once decoded. */
export const MAX_ATTACHMENT_BYTES = 3 * 1024 * 1024;
/** Both files together, so one request stays under the hosting limit (about 4.5 MB of JSON). */
export const MAX_ATTACHMENTS_TOTAL_BYTES = 3_250_000;
/** What Gemini reads inline. Photos are turned into JPG in the browser first, so most arrive as image/jpeg. */
export const ATTACHMENT_TYPES = ["image/jpeg", "image/png", "image/webp", "image/heic", "image/heif", "application/pdf"] as const;

/** Bytes in a base64 string once decoded. */
export const base64Bytes = (b64: string) => Math.max(0, Math.floor((b64.length * 3) / 4) - (b64.endsWith("==") ? 2 : b64.endsWith("=") ? 1 : 0));

/**
 * Checks attachments sent with a chat question: at most two, known types, real base64, under the size limits.
 * No attachments gives []; anything off gives null.
 */
export function parseAttachments(v: unknown): ChatAttachment[] | null {
  if (v == null) return [];
  if (!Array.isArray(v) || v.length > MAX_ATTACHMENTS) return null;
  const out: ChatAttachment[] = [];
  let total = 0;
  for (const a of v) {
    if (!a || typeof a !== "object") return null;
    const { name, mimeType, data } = a as Record<string, unknown>;
    if (typeof mimeType !== "string" || !(ATTACHMENT_TYPES as readonly string[]).includes(mimeType)) return null;
    if (typeof data !== "string" || !data || data.length % 4 !== 0 || !/^[A-Za-z0-9+/]+={0,2}$/.test(data)) return null;
    const bytes = base64Bytes(data);
    total += bytes;
    if (bytes > MAX_ATTACHMENT_BYTES || total > MAX_ATTACHMENTS_TOTAL_BYTES) return null;
    out.push({ name: (typeof name === "string" && cleanText(name, 80)) || "file", mimeType, data });
  }
  return out;
}

/** The language the chat should answer in (any of the app's languages), or undefined when not given. Null when it isn't one. */
export function parseReplyLang(v: unknown): UiLang | undefined | null {
  if (v == null) return undefined;
  return isUiLang(v) ? v : null;
}

const EARN_KEYS: readonly EarnKey[] = ["basic", "da", "hra", "special", "fuel", "phone", "other"];
const DED_KEYS: readonly DedKey[] = ["pf", "esic", "pt", "other"];
// Room for a crore-sized ESOP or RSU perquisite in one month.
const MAX_MONTHLY = 10_00_00_000;
const MAX_ANNUAL = 50_00_00_000;

const amount = (v: unknown, max: number) =>
  typeof v === "number" && Number.isFinite(v) && v >= 0 && v <= max ? Math.round(v) : null;
const text = (v: unknown, max = 60) => (typeof v === "string" && v.trim() ? cleanText(v, max) : null);

function lines<K extends string>(v: unknown, keys: readonly K[]): SlipLine<K>[] | null {
  if (!Array.isArray(v) || v.length > 40) return null;
  const out: SlipLine<K>[] = [];
  for (const l of v) {
    if (!l || typeof l !== "object") return null;
    const { key, label, amount: a, oneOff, full, taxFree } = l as Record<string, unknown>;
    // Only one-off lines may be negative: unpaid leave taken off this month's pay.
    const n = oneOff === true && typeof a === "number" && a < 0 ? -(amount(-a, MAX_MONTHLY) ?? NaN) : amount(a, MAX_MONTHLY);
    const lab = text(label);
    if (!keys.includes(key as K) || n === null || Number.isNaN(n) || !lab) return null;
    const f = full === undefined ? undefined : amount(full, MAX_MONTHLY);
    if (f === null) return null;
    out.push({
      key: key as K,
      label: lab,
      amount: n,
      ...(oneOff === true ? { oneOff: true } : {}),
      ...(f !== undefined ? { full: f } : {}),
      ...(taxFree === true ? { taxFree: true } : {}),
    });
  }
  return out;
}

/**
 * Checks a payslip sent by the browser before the server uses it: known line types,
 * sensible amounts, short clean text. Returns null if anything is off.
 */
export function parseSlip(v: unknown): PayslipRead | null {
  if (!v || typeof v !== "object") return null;
  const o = v as Record<string, unknown>;
  const earnings = lines(o.earnings, EARN_KEYS);
  const deductions = lines(o.deductions, DED_KEYS);
  const annualGross = amount(o.annualGross, MAX_ANNUAL);
  const tds = amount(o.tds, MAX_MONTHLY);
  const employerNps = amount(o.employerNps ?? 0, MAX_MONTHLY);
  if (!earnings?.length || !deductions || !annualGross || tds === null || employerNps === null) return null;
  if (!earnings.some((e) => e.key === "basic")) return null;
  const grossMonthly = earnings.reduce((t, e) => t + e.amount, 0);
  // A bonus month is checked against regular pay, since the bonus counts once in the year.
  const regular = regularMonthly({ earnings });
  if (regular <= 0 || annualGross < regular * 6 || annualGross > regular * 24) return null;

  let raise: PayslipRead["raise"] = null;
  if (o.raise != null) {
    const r = o.raise as Record<string, unknown>;
    const g = amount(r?.newAnnualGross, MAX_ANNUAL);
    if (!g || g <= annualGross || g > annualGross * 3) return null;
    raise = { newAnnualGross: g, from: text(r.from, 30) ?? "your next appraisal" };
  }

  const previous = previousOf(o.previous);
  return {
    month: text(o.month, 20),
    name: text(o.name),
    designation: text(o.designation),
    location: text(o.location),
    employer: text(o.employer, 80),
    annualGross,
    annualGrossPrinted: o.annualGrossPrinted === true,
    earnings,
    deductions,
    tds,
    employerNps,
    grossMonthly,
    net: grossMonthly - deductions.reduce((t, d) => t + d.amount, 0) - tds,
    raise,
    warnings: [],
    ...(o.regime === "old" || o.regime === "new" ? { regime: o.regime } : {}),
    ...(typeof o.joined === "string" && /^\d{4}-\d{2}-\d{2}$/.test(o.joined) ? { joined: o.joined } : o.joined === null ? { joined: null } : {}),
    ...(previous ? { previous } : {}),
  };
}

/** The old job's pay and tax this year, as printed on a joiner's payslip (Form 12B figures). */
function previousOf(v: unknown): PayslipRead["previous"] {
  if (!v || typeof v !== "object") return null;
  const o = v as Record<string, unknown>;
  const ok = (n: unknown, max: number) => typeof n === "number" && Number.isFinite(n) && n >= 0 && n <= max;
  if (!ok(o.gross, MAX_ANNUAL) || !ok(o.tds, MAX_ANNUAL) || !ok(o.pt, 1_00_000) || (o.gross as number) <= 0) return null;
  return { employer: text(o.employer, 80), gross: Math.round(o.gross as number), tds: Math.round(o.tds as number), pt: Math.round(o.pt as number) };
}

/** The person behind a payslip sent with an API request, or null if the payslip doesn't check out. */
export function parsePersona(v: unknown): Persona | null {
  const slip = parseSlip(v);
  return slip ? personaFromSlip(slip) : null;
}

export function parseLang(v: unknown): Lang | null {
  return v === "en" || v === "hi" ? v : null;
}

/** Keeps the last few turns, starting from a user message and ending with one. */
export function parseMessages(v: unknown): ChatMessage[] | null {
  if (!Array.isArray(v)) return null;
  const msgs: ChatMessage[] = [];
  for (const m of v.slice(-MAX_MESSAGES)) {
    if (!m || typeof m !== "object") return null;
    const { role, text: t0 } = m as Record<string, unknown>;
    if ((role !== "user" && role !== "assistant") || typeof t0 !== "string") return null;
    const t = t0.trim();
    if (!t || t.length > MAX_TEXT) return null;
    msgs.push({ role, text: t });
  }
  while (msgs.length && msgs[0].role !== "user") msgs.shift();
  if (!msgs.length || msgs[msgs.length - 1].role !== "user") return null;
  return msgs;
}
