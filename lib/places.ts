// Where in the app an answer can be seen. After each chat reply AprilSe offers up to two of these as cards;
// tapping one opens that screen at the right section. The AI may suggest places, but only from this list,
// and only ones that make sense for this payslip.
import type { IconName } from "@/components/Icon";
import { topicOf } from "./answers";
import { bucketsFor } from "./buckets";
import { paydaySummary, type Screen } from "./payday";
import type { Persona } from "./personas";

export const PLACE_IDS = ["payslip", "tax-check", "fix-tax", "perks", "nps", "regime", "buckets", "raise", "switch", "leaving", "passport", "year", "products", "rules", "ca"] as const;
export type PlaceId = (typeof PLACE_IDS)[number];
type W = { en: string; hi: string };
export type Place = {
  id: PlaceId;
  /** The screen it opens, or "ca" for the Talk to a CA flow. */
  screen: Screen | "ca";
  /** The section on that screen to bring into view. */
  anchor?: string;
  icon: IconName;
  title: W;
  sub: W;
};

export const PLACES: Record<PlaceId, Place> = {
  payslip: { id: "payslip", screen: "payslip", anchor: "split-title", icon: "payslip", title: { en: "Your payslip", hi: "आपकी स्लिप" }, sub: { en: "Every line, explained", hi: "हर लाइन का मतलब" } },
  "tax-check": { id: "tax-check", screen: "payslip", anchor: "check-title", icon: "check", title: { en: "Tax check", hi: "टैक्स जाँच" }, sub: { en: "What should be cut, and what was", hi: "कितना कटना चाहिए, कितना कटा" } },
  "fix-tax": { id: "fix-tax", screen: "save", anchor: "fix-title", icon: "shield", title: { en: "Fix the tax cut", hi: "कटौती ठीक करें" }, sub: { en: "A ready note to HR", hi: "HR के लिए तैयार नोट" } },
  perks: { id: "perks", screen: "save", anchor: "structure", icon: "spark", title: { en: "SmartPerks", hi: "SmartPerks" }, sub: { en: "Make allowances tax-free", hi: "भत्तों को टैक्स-फ़्री करें" } },
  nps: { id: "nps", screen: "save", anchor: "structure", icon: "save", title: { en: "SmartPerks or NPS", hi: "SmartPerks या NPS" }, sub: { en: "Compare the two for your pay", hi: "अपनी सैलरी पर दोनों की तुलना" } },
  regime: { id: "regime", screen: "regime", anchor: "regime", icon: "swap", title: { en: "Old or new regime", hi: "पुरानी या नई व्यवस्था" }, sub: { en: "Add your rent and savings, see who wins", hi: "किराया और बचत जोड़ें, देखें कौन बेहतर" } },
  buckets: { id: "buckets", screen: "save", anchor: "buckets", icon: "bank", title: { en: "Allowance buckets", hi: "भत्ता बकेट" }, sub: { en: "What's left to use this month", hi: "इस महीने कितना बाकी है" } },
  raise: { id: "raise", screen: "plan", icon: "plan", title: { en: "Plan a raise", hi: "बढ़ोतरी की योजना" }, sub: { en: "Slide the salary, see tax and take-home", hi: "सैलरी बदलें, टैक्स और हाथ में देखें" } },
  switch: { id: "switch", screen: "switch", icon: "briefcase", title: { en: "Changed jobs", hi: "नौकरी बदली" }, sub: { en: "Tax across both jobs", hi: "दोनों नौकरियों का टैक्स" } },
  leaving: { id: "leaving", screen: "leaving", icon: "exit", title: { en: "Leaving this job", hi: "नौकरी छोड़ना" }, sub: { en: "Your final settlement", hi: "आपका फ़ाइनल सेटलमेंट" } },
  passport: { id: "passport", screen: "passport", icon: "passport", title: { en: "Tax Passport", hi: "टैक्स पासपोर्ट" }, sub: { en: "Pay and tax to hand a new employer", hi: "नई कंपनी को देने के लिए सैलरी और टैक्स" } },
  year: { id: "year", screen: "year", icon: "calendar", title: { en: "Your year so far", hi: "आपका साल अब तक" }, sub: { en: "Tax cut against tax due", hi: "कटा टैक्स और बनता टैक्स" } },
  products: { id: "products", screen: "foryou", icon: "gift", title: { en: "For you", hi: "आपके लिए" }, sub: { en: "Ways to keep more of your pay", hi: "ज़्यादा बचाने के तरीके" } },
  rules: { id: "rules", screen: "rules", icon: "doc", title: { en: "Rulebook", hi: "नियम" }, sub: { en: "The law behind the numbers", hi: "आँकड़ों के पीछे का क़ानून" } },
  ca: { id: "ca", screen: "ca", icon: "shield", title: { en: "Talk to a CA", hi: "CA से बात करें" }, sub: { en: "Shared only if you say yes", hi: "आपकी हाँ पर ही साझा" } },
};

export const isPlaceId = (v: unknown): v is PlaceId => typeof v === "string" && (PLACE_IDS as readonly string[]).includes(v);

/** Whether a place has something to show for this payslip. */
export function placeFits(p: Persona, id: PlaceId): boolean {
  if (id === "fix-tax") return paydaySummary(p).tds.status === "wrongly-cut";
  if (id === "buckets") return bucketsFor(p).kind !== "none";
  return true;
}

const BY_TOPIC: Record<string, PlaceId[]> = {
  "wrong-tds": ["fix-tax", "tax-check"],
  "low-tds": ["tax-check", "nps"],
  "tax-check": ["tax-check", "fix-tax"],
  "how-much-tax": ["tax-check", "nps"],
  "why-no-tax": ["tax-check"],
  "pay-tax": ["tax-check"],
  "explain-slip": ["payslip"],
  "take-home": ["payslip"],
  yearly: ["year", "tax-check"],
  line: ["payslip"],
  "pf-esic": ["payslip"],
  "raise-tax": ["raise", "nps"],
  "what-if": ["raise"],
  "cut-tax": ["perks", "regime"],
  perks: ["perks", "buckets"],
  "perks-or-nps": ["nps"],
  nps: ["nps"],
  "old-regime": ["regime"],
  "perks-how": ["perks", "buckets"],
  "perks-track": ["buckets", "perks"],
  buckets: ["buckets", "perks"],
  about: ["products", "payslip"],
  "about-save": ["products", "nps"],
};

/** Words in the question that point at a place no suggested question covers. */
const BY_WORDS: [RegExp, PlaceId[]][] = [
  [/(chang|switch|join|new|previous|old|last|second|two|both)\w*.{0,15}\b(job|employer|company)|\bform\s?12\s?b\b|नौकरी बदल|नई नौकरी|पुरानी कंपनी/i, ["switch", "passport"]],
  [/resign|quit|leav(e|ing) (my|this|the) (job|company)|notice period|final settlement|full and final|\bf\s?&\s?f\b|\bfnf\b|gratuity|last working day|नौकरी छोड़|इस्तीफ|नोटिस पीरियड|ग्रेच्युटी/i, ["leaving", "passport"]],
  [/passport|पासपोर्ट/i, ["passport"]],
  [/capital gain|sold (shares|a house|property|stocks)|tax notice|income tax notice|\bnri\b|foreign income|freelanc|scrutiny|speak to (a|an) (ca|expert)|talk to (a|an) ca|need a ca|टैक्स नोटिस|CA से/i, ["ca"]],
  [/which (section|law|rule)|what (section|law|rule)|legal basis|under which|section \d|कौन सी धारा|किस नियम/i, ["rules"]],
  [/fixed deposit|\bfd\b|credit card|insta ?cash/i, ["products"]],
];

/**
 * Up to two places to offer after an answer. The AI's own picks come first (it has read the whole question),
 * led by any that the question's topic agrees with, then the topic's own. A question about anything else gets none.
 */
export function placesFor(p: Persona, question: string, topic?: string, fromAi: readonly PlaceId[] = []): PlaceId[] {
  const id = topic ?? topicOf(question, p);
  const words = BY_WORDS.filter(([re]) => re.test(question)).flatMap(([, ids]) => ids);
  const byTopic = id ? (BY_TOPIC[id] ?? BY_TOPIC[id.split(":")[0]] ?? []) : [];
  const own = [...words, ...byTopic];
  const out: PlaceId[] = [];
  // A place both the AI and the question's topic point at is the surest, so it leads.
  for (const x of [...fromAi.filter((id) => own.includes(id)), ...fromAi, ...own]) {
    // SmartPerks and "SmartPerks or NPS" are the same card on screen.
    const same = out.some((o) => o === x || (PLACES[o].screen === PLACES[x].screen && PLACES[o].anchor === PLACES[x].anchor));
    if (!same && placeFits(p, x)) out.push(x);
  }
  return out.slice(0, 2);
}

/** What the AI is told about places and tappable follow-ups. */
export const TRAILER_RULE = `- After your answer, add three last lines, always in this exact form, with the words NEXT, SHOW and RULES in English:
NEXT: up to three things the employee could tap next, separated by |. Each is under 8 words, in the answer's language, written as the employee would say it. If their question was unclear, ask one short question in your answer and put its likely answers here. No rupee amounts unless they are in FACTS.
SHOW: up to two of these ids, separated by |, that show in the app what you just explained, or the word none: payslip (every line explained), tax-check (tax that should be cut and was cut), fix-tax (note to HR for tax cut by mistake), perks (SmartPerks), nps (compare SmartPerks and NPS), regime (old or new regime), buckets (allowance buckets), raise (plan a raise), switch (changed jobs this year), leaving (final settlement), passport (Tax Passport), year (the tax year so far), rules (the tax rulebook), ca (talk to a CA). For a question that has nothing to do with pay or tax, use none.
RULES: up to two ids from the RULEBOOK (the words in square brackets) whose rule your answer relies on, separated by |, or the word none.`;

/** Splits the AI's reply into the answer, the follow-ups to tap, the places to show and the rules used. Anything odd is dropped. */
export function splitTrailer(raw: string): { text: string; options: string[]; places: PlaceId[]; rules: string[] } {
  const next = raw.match(/^[\s*_-]*NEXT\s*[*_]*:\s*(.*)$/im)?.[1] ?? "";
  const show = raw.match(/^[\s*_-]*SHOW\s*[*_]*:\s*(.*)$/im)?.[1] ?? "";
  const used = raw.match(/^[\s*_-]*RULES\s*[*_]*:\s*(.*)$/im)?.[1] ?? "";
  const text = raw
    .split("\n")
    .filter((l) => !/^[\s*_-]*(NEXT|SHOW|RULES)\s*[*_]*:/i.test(l))
    .join("\n")
    .trim();
  const options = [
    ...new Set(
      next
        .split("|")
        .map((o) => o.replace(/^[\s\d.)*"'“”-]+|[\s"'“”*]+$/g, "").trim())
        .filter((o) => o.length >= 2 && o.length <= 70 && !/^none$/i.test(o) && !/https?:/i.test(o)),
    ),
  ].slice(0, 3);
  const places = show.split(/[|,]/).map((s) => s.trim().toLowerCase()).filter(isPlaceId).slice(0, 2);
  const rules = used.split(/[|,]/).map((s) => s.replace(/[[\]*\s]/g, "").toLowerCase()).filter((s) => /^[a-z0-9-]{3,40}$/.test(s) && s !== "none");
  return { text, options, places: [...new Set(places)], rules: [...new Set(rules)].slice(0, 2) };
}
