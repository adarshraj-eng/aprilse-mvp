// AprilSe's tax rulebook: 60 salary, tax and labour rules for tax year 2026-27, each with the law it comes
// from, the reason for it, the catch and a worked example. The chat reads the rules that match a question
// before it answers. It has no screen of its own.
// Researched and checked on 23 December 2026. "official" = read in the Act, Rules, a government FAQ or
// portal; "secondary" = read in a law or tax publisher; "unverified" = general guidance, not a rule of law.
import data from "./rulebook-data.json";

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

export const RULEBOOK = data as Rule[];
const BY_ID = new Map(RULEBOOK.map((r) => [r.id, r]));
export const ruleById = (id: string) => BY_ID.get(id) ?? null;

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
