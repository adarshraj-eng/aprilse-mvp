// The payslip library: every uploaded payslip, grouped by person, with search and filters.
// Search runs on the device and understands months and years in the forms people type:
// "dec", "December 2026", "dec-26", "12/2026", "2026", Hindi month names, and names.
import { monthOrder, type PayslipRead } from "./payslip";
import { personKey } from "./year";

export type Entry = { id: string; slip: PayslipRead; colour: "green" | "amber" | "red" };

const MONTHS = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];
const HINDI: Record<string, number> = {
  जनवरी: 0, फ़रवरी: 1, फरवरी: 1, मार्च: 2, अप्रैल: 3, मई: 4, जून: 5, जुलाई: 6, अगस्त: 7, सितंबर: 8, सितम्बर: 8, अक्टूबर: 9, अक्तूबर: 9, नवंबर: 10, नवम्बर: 10, दिसंबर: 11, दिसम्बर: 11,
};

/** "dec", "sept", "december" → 11; null if the word isn't a month. Needs at least 3 letters. */
function monthOf(word: string): number | null {
  if (word in HINDI) return HINDI[word];
  if (word.length < 3) return null;
  // Only the start of a month's name ("dec", "sept", "decem"), so names like "Janaki" stay names.
  const i = MONTHS.findIndex((m) => m.startsWith(word));
  return i < 0 ? null : i;
}

const fullYear = (y: string) => (y.length === 2 ? 2000 + Number(y) : Number(y));

export type Query = { months: number[]; years: number[]; words: string[] };

/** Splits what was typed into months, years and other words (names, job, file). */
export function parseQuery(q: string): Query {
  const out: Query = { months: [], years: [], words: [] };
  const tokens = q.toLowerCase().replace(/[,']/g, " ").split(/\s+/).filter(Boolean);
  tokens.forEach((t, i) => {
    let m: RegExpMatchArray | null;
    if ((m = t.match(/^(\d{1,2})[/.-](\d{4}|\d{2})$/)) && Number(m[1]) >= 1 && Number(m[1]) <= 12) {
      out.months.push(Number(m[1]) - 1);
      out.years.push(fullYear(m[2]));
    } else if ((m = t.match(/^(20\d\d)$/))) out.years.push(Number(m[1]));
    else if ((m = t.match(/^([a-zऀ-ॿ]+)[-.]?(\d{4}|\d{2})$/)) && monthOf(m[1]) !== null) {
      out.months.push(monthOf(m[1])!);
      out.years.push(fullYear(m[2]));
    } else if (monthOf(t) !== null) out.months.push(monthOf(t)!);
    // "dec 26": a two-digit year right after a month.
    else if (/^\d{2}$/.test(t) && i > 0 && monthOf(tokens[i - 1]) !== null) out.years.push(fullYear(t));
    else out.words.push(t);
  });
  return out;
}

const monthYear = (s: PayslipRead) => {
  const o = monthOrder(s.month);
  return o === null ? null : { month: o % 12, year: Math.floor(o / 12) };
};

/** True if the payslip fits what was typed: any of the months, any of the years, and every other word. */
export function matches(s: PayslipRead, q: Query): boolean {
  const my = monthYear(s);
  if (q.months.length && (!my || !q.months.includes(my.month))) return false;
  if (q.years.length && (!my || !q.years.includes(my.year))) return false;
  const hay = [s.name, s.designation, s.location, s.file, s.month].filter(Boolean).join(" ").toLowerCase();
  return q.words.every((w) => hay.includes(w));
}

export type Filters = {
  people: string[];
  years: number[];
  months: number[];
  source: "all" | "device" | "ai";
  tax: "all" | "green" | "amber" | "red";
};

export const NO_FILTERS: Filters = { people: [], years: [], months: [], source: "all", tax: "all" };

export const filterCount = (f: Filters) =>
  f.people.length + f.years.length + f.months.length + (f.source !== "all" ? 1 : 0) + (f.tax !== "all" ? 1 : 0);

export function passes(e: Entry, f: Filters): boolean {
  const my = monthYear(e.slip);
  if (f.people.length && !f.people.includes(personKey(e.slip))) return false;
  if (f.years.length && (!my || !f.years.includes(my.year))) return false;
  if (f.months.length && (!my || !f.months.includes(my.month))) return false;
  if (f.source !== "all" && (e.slip.source ?? "device") !== f.source) return false;
  if (f.tax !== "all" && e.colour !== f.tax) return false;
  return true;
}

export type Group = { key: string; name: string; designation: string | null; entries: Entry[] };

/** One group per person, people in name order, each person's payslips latest first. */
export function groupByPerson(entries: Entry[]): Group[] {
  const groups = new Map<string, Group>();
  for (const e of entries) {
    const key = personKey(e.slip);
    const g = groups.get(key) ?? { key, name: e.slip.name ?? "", designation: e.slip.designation, entries: [] };
    g.entries.push(e);
    g.designation ??= e.slip.designation;
    groups.set(key, g);
  }
  const order = (e: Entry) => monthOrder(e.slip.month) ?? -1;
  return [...groups.values()]
    .map((g) => ({ ...g, entries: g.entries.sort((a, b) => order(b) - order(a)) }))
    .sort((a, b) => (a.name || "~").localeCompare(b.name || "~"));
}

/** "Jul–Dec 2026", "Nov 2025–Jan 2026" or "Dec 2026". */
export function monthRange(entries: Entry[]): string {
  const months = entries.map((e) => e.slip.month).filter((m): m is string => Boolean(m) && monthOrder(m) !== null);
  if (!months.length) return "";
  const sorted = [...months].sort((a, b) => monthOrder(a)! - monthOrder(b)!);
  const short = (m: string) => `${m.slice(0, 3)} ${m.split(" ")[1]}`;
  const [first, last] = [sorted[0], sorted[sorted.length - 1]];
  if (first === last) return short(first);
  if (first.split(" ")[1] === last.split(" ")[1]) return `${first.slice(0, 3)}–${short(last)}`;
  return `${short(first)}–${short(last)}`;
}

export const initials = (name: string | null) =>
  (name ?? "")
    .split(/\s+/)
    .filter(Boolean)
    .map((w) => w[0])
    .slice(0, 2)
    .join("")
    .toUpperCase() || "?";
