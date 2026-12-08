import type { DedKey, EarnKey, PayslipRead, SlipLine } from "./payslip";
import { cleanText, personaFromSlip, type Lang, type Persona } from "./personas";

export type FallbackReason =
  | "no-key"
  | "failed"
  | "blocked"
  | "timeout"
  | "number-check"
  | "sensitive"
  | "rate-limit";

export type AiReply = { reply: string; source: "ai" | "fallback"; reason?: FallbackReason };

export type ChatMessage = { role: "user" | "assistant"; text: string };

export const MAX_MESSAGES = 12;
export const MAX_TEXT = 600;

const EARN_KEYS: readonly EarnKey[] = ["basic", "da", "hra", "special", "fuel", "phone", "other"];
const DED_KEYS: readonly DedKey[] = ["pf", "esic", "pt", "other"];
const MAX_MONTHLY = 1_00_00_000;
const MAX_ANNUAL = 5_00_00_000;

const amount = (v: unknown, max: number) =>
  typeof v === "number" && Number.isFinite(v) && v >= 0 && v <= max ? Math.round(v) : null;
const text = (v: unknown, max = 60) => (typeof v === "string" && v.trim() ? cleanText(v, max) : null);

function lines<K extends string>(v: unknown, keys: readonly K[]): SlipLine<K>[] | null {
  if (!Array.isArray(v) || v.length > 20) return null;
  const out: SlipLine<K>[] = [];
  for (const l of v) {
    if (!l || typeof l !== "object") return null;
    const { key, label, amount: a, oneOff } = l as Record<string, unknown>;
    // Only one-off lines may be negative: unpaid leave taken off this month's pay.
    const n = oneOff === true && typeof a === "number" && a < 0 ? -(amount(-a, MAX_MONTHLY) ?? NaN) : amount(a, MAX_MONTHLY);
    const lab = text(label);
    if (!keys.includes(key as K) || n === null || Number.isNaN(n) || !lab) return null;
    out.push({ key: key as K, label: lab, amount: n, ...(oneOff === true ? { oneOff: true } : {}) });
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
  const regular = grossMonthly - earnings.filter((e) => e.oneOff).reduce((t, e) => t + e.amount, 0);
  if (regular <= 0 || annualGross < regular * 6 || annualGross > regular * 24) return null;

  let raise: PayslipRead["raise"] = null;
  if (o.raise != null) {
    const r = o.raise as Record<string, unknown>;
    const g = amount(r?.newAnnualGross, MAX_ANNUAL);
    if (!g || g <= annualGross || g > annualGross * 3) return null;
    raise = { newAnnualGross: g, from: text(r.from, 30) ?? "your next appraisal" };
  }

  return {
    month: text(o.month, 20),
    name: text(o.name),
    designation: text(o.designation),
    location: text(o.location),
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
  };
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
