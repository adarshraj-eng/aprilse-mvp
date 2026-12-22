// AprilSe's tax rulebook: 60 salary, tax and labour rules for tax year 2026-27, each with the law it comes
// from, the reason for it, the catch and a worked example. The chat reads the rules that match a question
// before it answers and names the ones it used; the Rulebook screen shows them all.
// Researched and checked on 23 December 2026. "official" = read in the Act, Rules, a government FAQ or
// portal; "secondary" = read in a law or tax publisher; "unverified" = general guidance, not a rule of law.
import { paydaySummary } from "./payday";
import type { Persona } from "./personas";
import data from "./rulebook-data.json";
import { joinedThisYear } from "./switch";
import { ZERO_TAX_GROSS } from "./tax";

type W = { en: string; hi: string };
export type Rule = {
  id: string;
  topic: string;
  title: W;
  rule: string;
  why: string;
  watchOut: string;
  example: string;
  regime: "new" | "old" | "both";
  oldRef: string;
  newRef: string;
  forms: string;
  source: { name: string; url: string };
  confidence: "official" | "secondary" | "unverified";
  /** Words in a question that point at this rule. */
  keys: string[];
};
/** A rule named under an answer. */
export type RuleRef = { id: string; title: W; ref: string };

export const RULEBOOK = data as Rule[];
const BY_ID = new Map(RULEBOOK.map((r) => [r.id, r]));
export const ruleById = (id: string) => BY_ID.get(id) ?? null;
export const refOf = (r: Rule): RuleRef => ({ id: r.id, title: r.title, ref: r.newRef.replace(/, 2025 Act$/, "") });

/** The rulebook's shelves, in reading order. */
export const SHELVES: { id: string; title: W; topics: string[] }[] = [
  { id: "tax", title: { en: "Tax and slabs", hi: "टैक्स और स्लैब" }, topics: ["slabs", "regime", "rebate", "surcharge", "tds"] },
  { id: "save", title: { en: "Ways to save", hi: "बचत के तरीके" }, topics: ["deductions-new", "deductions-old", "perquisites"] },
  { id: "pf", title: { en: "PF, ESIC, wages", hi: "PF, ESIC, वेतन" }, topics: ["pf-esic-pt", "labour-codes"] },
  { id: "jobs", title: { en: "Changing jobs", hi: "नौकरी बदलना" }, topics: ["job-change", "leaving"] },
  { id: "file", title: { en: "Filing and other income", hi: "रिटर्न और दूसरी आय" }, topics: ["filing", "other-income", "when-ca"] },
];
export const shelfOf = (r: Rule) => SHELVES.find((s) => s.topics.includes(r.topic))?.id ?? "tax";

const LATIN = /^[\x20-\x7e]+$/;
const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
/** English words match whole ("esi" is not in "design"), with a plural allowed; Hindi matches anywhere. */
const says = (text: string, key: string) =>
  LATIN.test(key) ? new RegExp(`(^|[^a-z0-9])${escape(key)}(s|es)?($|[^a-z0-9])`).test(text) : text.includes(key);

/** Rules that match what someone wrote, best first: longer, more specific words count for more. */
export function rulesFor(question: string, max = 4): Rule[] {
  const q = question.toLowerCase();
  return RULEBOOK.map((r) => ({ r, score: r.keys.reduce((s, k) => (says(q, k) ? s + k.length : s), 0) }))
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, max)
    .map((x) => x.r);
}

/** Search in the Rulebook screen: every word must appear somewhere in the rule. */
export function searchRules(words: string): Rule[] {
  const parts = words.toLowerCase().split(/\s+/).filter(Boolean);
  if (!parts.length) return RULEBOOK;
  return RULEBOOK.filter((r) => {
    const all = [r.title.en, r.title.hi, r.rule, r.why, r.oldRef, r.newRef, r.forms, ...r.keys].join(" ").toLowerCase();
    return parts.every((w) => all.includes(w));
  });
}

/** The few rules that decide this person's numbers, for the top of the Rulebook. */
export function rulesOnThisSlip(p: Persona): Rule[] {
  const ids: string[] = [];
  const s = paydaySummary(p);
  if (p.annualGross <= ZERO_TAX_GROSS) ids.push("rebate-new-regime");
  else ids.push("new-regime-slabs", "employer-nps");
  ids.push("standard-deduction");
  if (s.tds.status !== "ok") ids.push("tds-average-rate");
  if (joinedThisYear(p.slip) !== null) ids.push("previous-employer-income");
  if (p.deductions.some((d) => d.key === "pf")) ids.push("pf-contribution-ceiling");
  if (p.deductions.some((d) => d.key === "esic")) ids.push("esic");
  if (p.earnings.some((e) => e.key === "hra")) ids.push("hra");
  if (p.deductions.some((d) => d.key === "pt")) ids.push("professional-tax");
  return ids.slice(0, 5).map((id) => BY_ID.get(id)!);
}

/** The matching rules as facts for the AI. */
export function ruleFacts(rules: Rule[]): string {
  if (!rules.length) return "";
  return [
    "RULEBOOK (AprilSe's checked tax rules for tax year 2026-27, under the Income-tax Act, 2025, in force since 1 April 2026; trust these over your own memory and over older web pages, use only the ones that fit the question, and use the new form and section numbers with the old name in brackets):",
    ...rules.map(
      (r) =>
        `[${r.id}] ${r.title.en}. ${r.rule} Why: ${r.why}${r.watchOut ? ` Watch out: ${r.watchOut}` : ""}${r.example ? ` Example: ${r.example}` : ""} Law: ${r.newRef || "general guidance"}${
          r.oldRef ? ` (earlier ${r.oldRef})` : ""
        }.${r.confidence === "official" ? "" : " (From a secondary source: say a CA should confirm if it decides something big.)"}`,
    ),
  ].join("\n");
}
