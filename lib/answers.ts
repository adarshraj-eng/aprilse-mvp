// Suggested questions for the chat, and pre-written answers built from the engine's numbers.
// The pre-written answers show when live AI is off, fails, or fails the number check.
import { bucketsFor } from "./buckets";
import { generalAnswer } from "./general";
import { compareRegimes } from "./regime";
import { whatIfsIn, type WhatIf } from "./facts";
import { lakhs, rupees } from "./format";
import { foundBuckets } from "./found";
import { payslipExplanation } from "./explain";
import { annualBasicAt, annualBills, monthlyPay, paydaySummary } from "./payday";
import type { Lang, Persona } from "./personas";
import { rulesFor } from "./rulebook";
import { perksFor } from "./smartperks";
import { ZERO_TAX_GROSS, npsCheck, raiseImpact, salaryTax } from "./tax";

export type Chip = { id: string; en: string; hi: string };

/** The first three suggested questions, picked from what this payslip shows. */
export function chipsFor(p: Persona): Chip[] {
  return allChipsFor(p).slice(0, 3);
}

/** Every question that fits this payslip, most useful first. The chat moves through them as you ask. */
export function allChipsFor(p: Persona): Chip[] {
  const s = paydaySummary(p);
  const tax = s.annualTax;
  const allowances = annualBills(p) > 0;
  const cut = rupees(s.tds.actualMonthly);
  const all: (Chip | false)[] = [
    s.tds.status === "wrongly-cut" && {
      id: "wrong-tds",
      en: `Why was ${cut} tax cut when I owe none?`,
      hi: `टैक्स नहीं बनता, फिर ${cut} क्यों कटे?`,
    },
    s.tds.status === "too-low" && { id: "low-tds", en: "Is enough tax being cut?", hi: "क्या पूरा टैक्स कट रहा है?" },
    tax === 0 && s.tds.status === "ok" && p.annualGross >= 5_00_000 && {
      id: "why-no-tax",
      en: "Why was no tax cut this month?",
      hi: "इस महीने टैक्स क्यों नहीं कटा?",
    },
    !!p.raise && { id: "raise-tax", en: "What happens to my tax after the raise?", hi: "बढ़ी सैलरी पर मेरा टैक्स कितना होगा?" },
    allowances && tax > 0 && { id: "cut-tax", en: `How do I stop paying ${rupees(tax)} tax?`, hi: `${rupees(tax)} टैक्स कैसे बचाऊँ?` },
    !allowances && (tax > 0 || !!p.raise) && {
      id: "perks-or-nps",
      en: p.raise ? "SmartPerks or NPS: which suits me?" : `How can I cut my ${rupees(tax)} tax?`,
      hi: p.raise ? "SmartPerks या NPS: मेरे लिए क्या ठीक है?" : `${rupees(tax)} टैक्स कैसे कम करूँ?`,
    },
    allowances && tax > 0 && { id: "perks", en: "How does SmartPerks save me tax?", hi: "SmartPerks से टैक्स कैसे बचेगा?" },
    p.deductions.some((d) => d.key === "esic") && { id: "pf-esic", en: "What are PF and ESIC?", hi: "PF और ESIC क्या हैं?" },
    tax === 0 && p.annualGross < 5_00_000 && { id: "pay-tax", en: "Do I have to pay income tax?", hi: "क्या मुझे आयकर देना है?" },
    p.annualGross > ZERO_TAX_GROSS && { id: "old-regime", en: "Should I pick the old tax regime?", hi: "क्या मुझे पुरानी टैक्स व्यवस्था चुननी चाहिए?" },
    { id: "explain-slip", en: "Explain my payslip", hi: "मेरी सैलरी स्लिप समझाइए" },
    // Follow-ups, offered once the first questions have been asked.
    (tax > 0 || !!p.raise) && { id: "nps", en: "Tell me more about employer NPS", hi: "कंपनी NPS के बारे में और बताइए" },
    p.deductions.some((d) => d.key === "pf") &&
      !p.deductions.some((d) => d.key === "esic") && { id: "pf-esic", en: "What is PF?", hi: "PF क्या है?" },
    salaryChip(whatIfSalary(p)),
    p.annualGross <= ZERO_TAX_GROSS && { id: "old-regime", en: "Should I pick the old tax regime?", hi: "क्या मुझे पुरानी टैक्स व्यवस्था चुननी चाहिए?" },
    // Deeper questions about this payslip, offered as the chat goes on.
    (s.tds.status === "too-high" || (s.tds.status === "ok" && tax > 0)) && {
      id: "tax-check",
      en: "Is my tax being cut right?",
      hi: "क्या मेरा टैक्स सही कट रहा है?",
    },
    tax > 0 && { id: "how-much-tax", en: "How much tax will I pay this year?", hi: "इस साल मुझे कितना टैक्स देना होगा?" },
    { id: "take-home", en: "How is my take-home worked out?", hi: "मेरे हाथ में आने वाली सैलरी कैसे बनती है?" },
    { id: "yearly", en: "What is my yearly salary?", hi: "मेरी सालाना सैलरी कितनी है?" },
    ...LINE_CHIPS.filter((l) => [...p.earnings, ...p.deductions].some((e) => e.key === l.key)).map((l) => ({
      id: `line:${l.key}`,
      en: `What is ${l.en}?`,
      hi: `${l.hi} क्या है?`,
    })),
    // For someone new: what AprilSe is, and how SmartPerks works.
    ABOUT_CHIP,
    { id: "about-save", en: "How will AprilSe help me save tax?", hi: "AprilSe टैक्स बचाने में कैसे मदद करेगा?" },
    { id: "perks-how", en: "Do I spend my own money first?", hi: "क्या पहले अपना पैसा खर्च करना होगा?" },
    { id: "perks-track", en: "Will it remind me to use my allowances?", hi: "क्या यह भत्ते इस्तेमाल करने की याद दिलाएगा?" },
    { id: "buckets", en: "What are my allowance buckets?", hi: "मेरी भत्ता बकेट क्या हैं?" },
  ];
  const seen = new Set<string>();
  return all.filter((c): c is Chip => Boolean(c) && !seen.has((c as Chip).id) && Boolean(seen.add((c as Chip).id)));
}

/** Offered first in a new chat, for anyone who isn't sure what AprilSe is. */
const ABOUT_CHIP: Chip = { id: "about", en: "What can AprilSe do for me?", hi: "AprilSe मेरे लिए क्या कर सकता है?" };

/** Typed questions about AprilSe itself and how SmartPerks works, checked before the tax keywords. */
const ABOUT_TOPICS: [RegExp, string][] = [
  [
    /wallet|reimburs|own money|(pay|spend) (it |them )?(first|upfront)|prepaid|upload .{0,10}bills?|bill uploads?|how does smart ?perks work|वॉलेट|अपना पैसा|अपने पैसे|पहले (पैसे|खर्च)|भरपाई/i,
    "perks-how",
  ],
  [
    /remind|nudge|alert|notif|\bwarn|on track|track (my )?spend|(money|amount|balance) left|left in (my|the|each)|over ?spend|exceed|(cross|go|goes|going|went) (over )?.{0,15}limit|याद दिला|अलर्ट|सीमा पार|सीमा से (ज़्यादा|ज्यादा|ऊपर)/i,
    "perks-track",
  ],
  [/bucket|बकेट/i, "buckets"],
  [/help.{0,20}save|save.{0,20}help|how (will|would|can|does) (this|it|the app|april ?se|you).{0,25}(save|tax)|टैक्स बचाने में|बचत में मदद/i, "about-save"],
  [
    /what (is|does) (this|the) (app|tool)|what('s| is) april ?se|what (does|can) (april ?se|it|this|you) do|what can you do|who are you|how does (this|the) (app|tool) work|how does april ?se work|(don'?t|do not) understand (this|the|what)|(यह|ये) (ऐप|टूल) क्या|april ?se क्या|(april ?se|यह|ये|ऐप|आप) (मेरे लिए )?क्या कर सकत|(ऐप|टूल|april ?se) कैसे काम करता/i,
    "about",
  ],
];

/** Payslip lines worth a "what is this?" question (PF and ESIC have their own). */
const LINE_CHIPS = [
  { key: "basic", en: "basic pay", hi: "मूल वेतन" },
  { key: "hra", en: "HRA", hi: "HRA (मकान किराया भत्ता)" },
  { key: "da", en: "DA", hi: "महँगाई भत्ता (DA)" },
  { key: "special", en: "the special allowance", hi: "विशेष भत्ता" },
  { key: "fuel", en: "the fuel allowance", hi: "ईंधन भत्ता" },
  { key: "phone", en: "the phone allowance", hi: "फ़ोन भत्ता" },
  { key: "pt", en: "professional tax", hi: "प्रोफेशनल टैक्स" },
];

/** A salary about a fifth higher (or the raise, plus a bit more), for the "what if" question. */
const whatIfSalary = (p: Persona) => Math.round(((p.raise?.newAnnualGross ?? p.annualGross) * 1.2) / 10_000) * 10_000;

// What-if suggestions carry their amount in the id ("what-if:bonus:100000"), so the next ones can build on it.
const round = (n: number) => (n >= 1_00_000 ? Math.round(n / 10_000) * 10_000 : Math.round(n / 5_000) * 5_000);
const money = (n: number) => (n >= 1_00_000 ? lakhs(n) : rupees(n));
const inRange = (n: number) => n >= 5_000 && n <= 50_00_000;

function salaryChip(g: number): Chip {
  return { id: `what-if:salary:${g}`, en: `What would my tax be at ${lakhs(g)}?`, hi: `${lakhs(g)} पर मेरा टैक्स कितना होगा?` };
}
function bonusChip(b: number): Chip | null {
  if (!inRange(b)) return null;
  return { id: `what-if:bonus:${b}`, en: `What if I got a ${money(b)} bonus?`, hi: `${money(b)} का बोनस मिले तो?` };
}
function raisePctChip(pct: number): Chip | null {
  if (pct <= 0 || pct > 100) return null;
  return { id: `what-if:hike-pct:${pct}`, en: `What about a ${pct}% raise?`, hi: `${pct}% बढ़ोतरी हो तो?` };
}
function raiseByChip(a: number): Chip | null {
  if (!inRange(a)) return null;
  return { id: `what-if:hike-amount:${a}`, en: `What about a raise of ${money(a)}?`, hi: `${money(a)} की बढ़ोतरी हो तो?` };
}

/** The suggestion id for a what-if the employee asked about. */
function whatIfId(w: WhatIf): string {
  if (w.kind === "bonus") return `what-if:bonus:${w.amount}`;
  if (w.kind === "hike-pct") return `what-if:hike-pct:${w.pct}`;
  if (w.kind === "hike-amount") return `what-if:hike-amount:${w.amount}`;
  return `what-if:salary:${w.gross}`;
}

/**
 * After a what-if, the natural next ones: a bigger amount, and the other kind of extra pay.
 * Each takes the first option not asked yet, so the chat keeps moving.
 */
function nextWhatIfs(p: Persona, last: string, asked: Set<string>): Chip[] {
  const [family, kind, raw] = last.split(":");
  const v = Number(raw);
  if (family !== "what-if" || !v) return [];
  const firstNew = (options: (Chip | null)[]) => options.find((c): c is Chip => Boolean(c) && !asked.has(c!.id)) ?? null;
  const monthsPay = round(p.annualGross / 12);
  const bonuses = firstNew([monthsPay, monthsPay * 2, monthsPay * 3].map((b) => bonusChip(round(b))));
  const raises = firstNew([10, 15, 20, 25].map(raisePctChip));
  const bigger = (make: (n: number) => Chip | null) => firstNew([2, 3, 1.5, 4].map((k) => make(round(v * k))));
  const next =
    kind === "bonus"
      ? [bigger(bonusChip), raises]
      : kind === "hike-pct"
        ? [firstNew((v < 20 ? [v + 5, v + 10, v + 15] : [v + 10, v + 20, v - 5]).map(raisePctChip)), bonuses]
        : kind === "hike-amount"
          ? [bigger(raiseByChip), bonuses]
          : [firstNew([1.1, 1.2, 1.3].map((k) => (v * k <= 5_00_00_000 ? salaryChip(round(v * k)) : null))), bonuses];
  return next.filter((c): c is Chip => Boolean(c));
}

/** After each answer, the questions people usually ask next. "what-if" and "line" stand for any of that kind. */
const FOLLOW: Record<string, string[]> = {
  "why-no-tax": ["raise-tax", "what-if", "perks-or-nps"],
  "raise-tax": ["perks-or-nps", "nps", "what-if"],
  "perks-or-nps": ["perks", "perks-how", "nps", "old-regime"],
  "cut-tax": ["perks", "perks-how", "nps", "old-regime"],
  perks: ["perks-how", "nps", "cut-tax", "old-regime"],
  nps: ["perks", "perks-or-nps", "old-regime"],
  "wrong-tds": ["pay-tax", "explain-slip", "what-if"],
  "low-tds": ["perks-or-nps", "cut-tax", "nps"],
  "pf-esic": ["pay-tax", "take-home", "explain-slip", "what-if"],
  "pay-tax": ["pf-esic", "explain-slip", "what-if"],
  "explain-slip": ["take-home", "line", "pf-esic", "why-no-tax", "cut-tax"],
  "old-regime": ["perks-or-nps", "nps", "what-if"],
  "what-if": ["perks-or-nps", "raise-tax", "old-regime", "cut-tax"],
  "tax-check": ["how-much-tax", "cut-tax", "perks-or-nps", "take-home"],
  "how-much-tax": ["tax-check", "cut-tax", "perks-or-nps", "what-if"],
  "take-home": ["pf-esic", "line", "explain-slip", "tax-check"],
  yearly: ["how-much-tax", "what-if", "take-home"],
  line: ["line", "take-home", "explain-slip"],
  refund: ["pay-tax", "explain-slip", "what-if"],
  about: ["about-save", "perks-how", "explain-slip"],
  "about-save": ["perks-how", "perks-track", "nps"],
  "perks-how": ["buckets", "perks-track", "perks", "about-save"],
  "perks-track": ["buckets", "perks-how", "about-save", "explain-slip"],
  buckets: ["perks-track", "perks-how", "perks", "about-save"],
};

const family = (id: string) => id.split(":")[0];

/**
 * The next three suggestions: questions not asked yet, with follow-ups to the last one first
 * (for a what-if, ones built on its amount). Suggestions passed over move to the back.
 * Before anything is asked, these are the first three for the payslip.
 */
export function followUps(p: Persona, asked: string[], last?: string, passedOver: string[] = []): Chip[] {
  const done = new Set(asked);
  const pool = allChipsFor(p).filter((c) => !done.has(c.id));
  const first: Chip[] = last ? nextWhatIfs(p, last, done) : [];
  for (const want of (last && (FOLLOW[last] ?? FOLLOW[family(last)])) || []) {
    const c = pool.find((c) => (c.id === want || family(c.id) === want) && !first.some((f) => f.id === c.id));
    if (c) first.push(c);
  }
  const rest = pool.filter((c) => !first.some((f) => f.id === c.id));
  const skip = new Set(passedOver);
  return [...first, ...rest.filter((c) => !skip.has(c.id)), ...rest.filter((c) => skip.has(c.id))].slice(0, 3);
}

/** A message in the chat, as far as suggestions care. */
export type ChatTurn = { role: "user" | "assistant"; topic?: string; shown?: string[]; mock?: boolean };

/**
 * The suggestions to show under a conversation. They follow the latest question; if it was about
 * something the suggestions don't cover, they stay on the last topic but swap in ones not shown yet.
 */
export function suggestionsFor(p: Persona, turns: ChatTurn[]): Chip[] {
  const asks = turns.filter((t) => t.role === "user" && !t.mock);
  const asked = asks.flatMap((t) => (t.topic ? [t.topic] : []));
  const passedOver = asks.flatMap((t) => (t.shown ?? []).filter((id) => id !== t.topic));
  const latest = asks[asks.length - 1];
  // A new chat opens with "What can AprilSe do for me?", for anyone not sure what this is.
  if (!latest) return [ABOUT_CHIP, ...followUps(p, []).slice(0, 2)];
  if (latest.topic) {
    const next = followUps(p, asked, latest.topic, passedOver);
    // Asked about a topic again: don't leave the same three on screen.
    const same = next.length === latest.shown?.length && next.every((c) => latest.shown!.includes(c.id));
    const fresh = same ? followUps(p, [...asked, ...latest.shown!], latest.topic, passedOver) : [];
    return fresh.length ? fresh : next;
  }
  const lastTopic = asked[asked.length - 1];
  const fresh = followUps(p, [...asked, ...(latest.shown ?? [])], lastTopic, passedOver);
  return fresh.length ? fresh : followUps(p, asked, lastTopic, passedOver);
}

/** Which suggested question a typed question is closest to, if any. With the payslip, prefers questions it offers. */
export function topicOf(question: string, p?: Persona): string | undefined {
  const [w] = whatIfsIn(question, p?.annualGross ?? 10_00_000);
  if (w) return whatIfId(w);
  const hits = [...ABOUT_TOPICS, ...KEYWORDS, ...MORE_TOPICS].filter(([re]) => re.test(question)).map(([, id]) => id);
  // "What is the fuel allowance?" is about that payslip line, not SmartPerks.
  if (ASKS_WHAT.test(question)) hits.sort((a, b) => Number(b.startsWith("line:")) - Number(a.startsWith("line:")));
  if (!p) return hits[0];
  const offered = new Set(allChipsFor(p).map((c) => c.id));
  return hits.find((id) => offered.has(id)) ?? hits[0];
}

const ASKS_WHAT = /^\s*(what('s| is| are)|explain)\b|क्या (है|होता है|होते हैं)\s*\??\s*$/i;

type Answer = { en: string; hi: string };

function pfEsic(p: Persona): Answer {
  const pf = p.deductions.find((d) => d.key === "pf");
  const esic = p.deductions.find((d) => d.key === "esic");
  const en = [
    pf && `PF (${rupees(pf.amount)} a month) is your savings: your employer adds the same amount, and the money stays yours.`,
    esic && `ESIC (${rupees(esic.amount)}) is health cover for you and your family.`,
    "Neither is income tax.",
  ].filter(Boolean);
  const hi = [
    pf && `PF (हर महीने ${rupees(pf.amount)}) आपकी बचत है: कंपनी भी इतना ही जोड़ती है, और यह पैसा आपका रहता है।`,
    esic && `ESIC (${rupees(esic.amount)}) आपके और परिवार का स्वास्थ्य बीमा है।`,
    "इनमें से कोई भी आयकर नहीं है।",
  ].filter(Boolean);
  return { en: en.join(" "), hi: hi.join(" ") };
}

function answerFor(p: Persona, id: string): Answer | null {
  const s = paydaySummary(p);
  const tax = salaryTax({ grossSalary: p.annualGross });
  switch (id) {
    case "wrong-tds":
      if (s.tds.status !== "wrongly-cut") return null;
      return {
        en: `${rupees(s.tds.actualMonthly)} of income tax was cut this month, but on ${lakhs(p.annualGross)} a year your taxable income is ${rupees(
          tax.taxableIncome,
        )}, under ₹12 lakh, so your tax is ₹0. Ask HR to stop the cut and check your tax declaration says the new regime. Anything already cut comes back when you file your return after the year ends.`,
        hi: `इस महीने ${rupees(s.tds.actualMonthly)} आयकर कटा, लेकिन ${lakhs(p.annualGross)} सालाना पर आपकी टैक्स योग्य आय ${rupees(
          tax.taxableIncome,
        )} है, जो ₹12 लाख से कम है, इसलिए टैक्स ₹0 है। HR से कटौती रोकने को कहें और देखें कि टैक्स डिक्लेरेशन में नई व्यवस्था लिखी हो। जो कट चुका है, वह साल के बाद रिटर्न भरने पर वापस मिलेगा।`,
      };
    case "low-tds":
      if (s.tds.status !== "too-low") return null;
      return {
        en: `Not quite. On ${lakhs(p.annualGross)} a year your tax is about ${rupees(tax.total)}, or ${rupees(
          s.tds.expectedMonthly,
        )} a month, but ${rupees(s.tds.actualMonthly)} was cut this month. Your employer may cut more in Feb–Mar, or you pay the rest when you file. Check that your declaration with HR is up to date, or lower the tax itself with SmartPerks or NPS.`,
        hi: `पूरा नहीं। ${lakhs(p.annualGross)} सालाना पर आपका टैक्स लगभग ${rupees(tax.total)} है, यानी हर महीने ${rupees(
          s.tds.expectedMonthly,
        )}, पर इस महीने ${rupees(s.tds.actualMonthly)} कटा। कंपनी फ़रवरी–मार्च में ज़्यादा काट सकती है, या बाकी रिटर्न भरते समय देना होगा। HR के पास अपना डिक्लेरेशन देख लें, या SmartPerks या NPS से टैक्स ही कम करें।`,
      };
    case "explain-slip":
      return { en: payslipExplanation(p, s, "en"), hi: payslipExplanation(p, s, "hi") };
    case "why-no-tax":
      if (tax.total > 0) return null;
      return {
        en: `On ${lakhs(p.annualGross)} a year your taxable income is ${rupees(tax.taxableIncome)}, under ₹12 lakh, so your tax for the year is ₹0. Your employer is right not to cut any.`,
        hi: `${lakhs(p.annualGross)} सालाना पर आपकी टैक्स योग्य आय ${rupees(tax.taxableIncome)} है, जो ₹12 लाख से कम है, इसलिए साल का टैक्स ₹0 है। कंपनी का टैक्स न काटना सही है।`,
      };
    case "raise-tax": {
      if (!p.raise) return null;
      const g = p.raise.newAnnualGross;
      const r = raiseImpact(p.annualGross, g);
      const nb = annualBasicAt(p, g);
      const c = npsCheck({ existingEmployerNps: (p.slip.employerNps ?? 0) * 12, grossSalary: g, annualBasic: nb, employerPf: Math.round(nb * 0.12) });
      const fix = c.zeroTax
        ? {
            en: ` Moving ${rupees(c.zeroTax.employerNps)} a year into SmartPerks or employer NPS brings it to ₹0 (2026-27 rules).`,
            hi: ` साल के ${rupees(c.zeroTax.employerNps)} SmartPerks या कंपनी के NPS में डालने से यह ₹0 हो जाता है (2026-27 के नियम)।`,
          }
        : { en: "", hi: "" };
      return {
        en: `On ${lakhs(g)} from ${p.raise.from}, tax would be ${rupees(r.after.total)} a year, about ${rupees(
          r.after.monthlyTax,
        )} a month. Your take-home still rises, from ${rupees(s.takeHome)} to ${rupees(monthlyPay(p, g).takeHome)} a month.${fix.en}`,
        hi: `${p.raise.from} से ${lakhs(g)} पर साल का टैक्स ${rupees(r.after.total)} होगा, यानी हर महीने लगभग ${rupees(
          r.after.monthlyTax,
        )}। फिर भी हाथ में आने वाला पैसा ${rupees(s.takeHome)} से बढ़कर ${rupees(monthlyPay(p, g).takeHome)} होगा।${fix.hi}`,
      };
    }
    case "nps": {
      const g = p.raise?.newAnnualGross ?? p.annualGross;
      const nb = annualBasicAt(p, g);
      const c = npsCheck({ existingEmployerNps: (p.slip.employerNps ?? 0) * 12, grossSalary: g, annualBasic: nb, employerPf: Math.round(nb * 0.12) });
      const o = c.zeroTax ?? c.max;
      if (c.withoutNps.total === 0)
        return {
          en: "Your tax is already ₹0, so NPS won't save tax. It is still an option for retirement savings.",
          hi: "आपका टैक्स पहले से ₹0 है, इसलिए NPS से टैक्स नहीं बचेगा। रिटायरमेंट की बचत के लिए यह फिर भी एक विकल्प है।",
        };
      const cash = o.monthlyCashChange;
      const opener = p.raise
        ? { en: "After your raise, it can be.", hi: "बढ़ी सैलरी के बाद, हो सकता है।" }
        : { en: "It can be.", hi: "हो सकता है।" };
      return {
        en: `${opener.en} With ${rupees(o.employerNps)} a year in employer NPS, tax falls from ${rupees(c.withoutNps.total)} to ${rupees(
          o.tax,
        )}, and your in-hand pay ${cash < 0 ? `drops by only ${rupees(-cash)}` : cash > 0 ? `rises by ${rupees(cash)}` : "stays the same"} a month. The catch: NPS is retirement money, mostly invested until you are 60. AprilSe suggests; you decide.`,
        hi: `${opener.hi} साल के ${rupees(o.employerNps)} कंपनी के NPS में जाने से टैक्स ${rupees(c.withoutNps.total)} से ${rupees(
          o.tax,
        )} हो जाता है, और हाथ में आने वाला पैसा हर महीने ${
          cash < 0 ? `सिर्फ़ ${rupees(-cash)} कम होता है` : cash > 0 ? `${rupees(cash)} बढ़ता है` : "उतना ही रहता है"
        }। ध्यान रखें: NPS रिटायरमेंट का पैसा है, ज़्यादातर 60 साल तक निवेश रहता है। AprilSe सुझाव देता है, फ़ैसला आपका।`,
      };
    }
    case "perks-or-nps": {
      if (annualBills(p) > 0 && tax.total > 0 && !p.raise) return answerFor(p, "cut-tax");
      const g = p.raise?.newAnnualGross ?? p.annualGross;
      const nb = annualBasicAt(p, g);
      const c = npsCheck({ existingEmployerNps: (p.slip.employerNps ?? 0) * 12, grossSalary: g, annualBasic: nb, employerPf: Math.round(nb * 0.12) });
      const perks = perksFor(p, g);
      if (c.withoutNps.total === 0)
        return {
          en: "Your tax is already ₹0, so neither will save tax. SmartPerks can still make everyday spends easier, and NPS is an option for retirement.",
          hi: "आपका टैक्स पहले से ₹0 है, इसलिए किसी से टैक्स नहीं बचेगा। SmartPerks रोज़ के खर्च आसान कर सकता है, और NPS रिटायरमेंट का विकल्प है।",
        };
      const o = c.zeroTax ?? c.max;
      if (!perks)
        return {
          en: `Employer NPS: ${rupees(o.employerNps)} a year takes your tax from ${rupees(c.withoutNps.total)} to ${rupees(o.tax)}, but it mostly stays invested until 60. Your payslip has no flexible pay to move into SmartPerks, so HR would first have to change how your pay is split.`,
          hi: `कंपनी NPS: साल के ${rupees(o.employerNps)} से टैक्स ${rupees(c.withoutNps.total)} से ${rupees(o.tax)} हो जाता है, पर यह ज़्यादातर 60 साल तक निवेश रहता है। आपकी स्लिप में SmartPerks में डालने लायक लचीला वेतन नहीं है, इसलिए पहले HR को सैलरी का बँटवारा बदलना होगा।`,
        };
      const opener = p.raise
        ? { en: "After your raise, both work.", hi: "बढ़ी सैलरी के बाद, दोनों काम करते हैं।" }
        : { en: "Both work.", hi: "दोनों काम करते हैं।" };
      return {
        en: `${opener.en} SmartPerks: ${rupees(perks.amount)} a year of meals, fuel and phone spends takes your tax from ${rupees(
          c.withoutNps.total,
        )} to ${rupees(perks.tax)}, with no lock-in. Employer NPS: ${rupees(o.employerNps)} a year takes it to ${rupees(
          o.tax,
        )}, but it mostly stays invested until 60. AprilSe suggests; you decide.`,
        hi: `${opener.hi} SmartPerks: साल के ${rupees(perks.amount)} खाने, ईंधन और फ़ोन पर खर्च से टैक्स ${rupees(
          c.withoutNps.total,
        )} से ${rupees(perks.tax)} हो जाता है, कोई लॉक-इन नहीं। कंपनी NPS: साल के ${rupees(o.employerNps)} से टैक्स ${rupees(
          o.tax,
        )} हो जाता है, पर यह ज़्यादातर 60 साल तक निवेश रहता है। AprilSe सुझाव देता है, फ़ैसला आपका।`,
      };
    }
    case "perks": {
      const a = p.unclaimedAllowances;
      if (!a?.length) return answerFor(p, "perks-or-nps");
      const bills = annualBills(p);
      const withPerks = salaryTax({ grossSalary: p.annualGross, exemptReimbursements: bills });
      return {
        en: `Pay for fuel and your phone bill by UPI in the SalarySe app, and SmartPerks claims the allowance as you pay, with no bills to upload. For you that is ${rupees(
          bills,
        )} a year, which takes your tax from ${rupees(tax.total)} to ${rupees(
          withPerks.total,
        )}. It is tax-free only if your employer's plan covers it and the spending is real and for work (fuel for a vehicle you own).`,
        hi: `ईंधन और फ़ोन बिल का भुगतान SalarySe ऐप में UPI से करें, SmartPerks उसी समय भत्ता क्लेम कर देता है, कोई बिल अपलोड नहीं। आपके लिए यह साल का ${rupees(
          bills,
        )} है, जिससे टैक्स ${rupees(tax.total)} से ${rupees(
          withPerks.total,
        )} हो जाता है। यह तभी टैक्स-फ़्री है जब कंपनी का प्लान इसे शामिल करे और खर्च असली और काम के लिए हो (अपनी गाड़ी का ईंधन)।`,
      };
    }
    case "refund": {
      const w = p.outsideWork;
      if (!w) return null;
      const all = salaryTax({ grossSalary: p.annualGross, otherIncome: w.fees });
      return {
        en: `The agency cut ${rupees(w.tdsCut)} of TDS on your ${rupees(w.fees)} of fees. With your salary, your taxable income is ${rupees(
          all.taxableIncome,
        )}, and tax on that is ${rupees(all.total)}. So file an income tax return after the year ends, and the full ${rupees(
          w.tdsCut,
        )} can come back to you.`,
        hi: `एजेंसी ने आपकी ${rupees(w.fees)} फ़ीस पर ${rupees(w.tdsCut)} TDS काटा। सैलरी और फ़ीस मिलाकर आपकी टैक्स योग्य आय ${rupees(
          all.taxableIncome,
        )} है, जिस पर टैक्स ${rupees(all.total)} बनता है। इसलिए साल खत्म होने के बाद आयकर रिटर्न भरें, पूरे ${rupees(
          w.tdsCut,
        )} वापस मिल सकते हैं।`,
      };
    }
    case "pf-esic":
      return pfEsic(p);
    case "pay-tax":
      return tax.total === 0
        ? {
            en: `No. On ${lakhs(p.annualGross)} a year your tax is ₹0: salary up to ₹12.75L pays no tax.${
              p.outsideWork ? ` Filing a return is still worth it to get back the ${rupees(p.outsideWork.tdsCut)}.` : ""
            }`,
            hi: `नहीं। ${lakhs(p.annualGross)} सालाना पर आपका टैक्स ₹0 है: ₹12.75L तक की सैलरी पर टैक्स नहीं लगता।${
              p.outsideWork ? ` फिर भी ${rupees(p.outsideWork.tdsCut)} वापस पाने के लिए रिटर्न भरना फ़ायदेमंद है।` : ""
            }`,
          }
        : {
            en: `Yes: about ${rupees(tax.total)} for the year, which your employer cuts from salary each month.`,
            hi: `हाँ: साल का लगभग ${rupees(tax.total)}, जो कंपनी हर महीने सैलरी से काटती है।`,
          };
    case "cut-tax": {
      const bills = annualBills(p);
      if (!bills || tax.total === 0) return answerFor(p, "perks-or-nps");
      const withBills = salaryTax({ grossSalary: p.annualGross, exemptReimbursements: bills });
      const c = npsCheck({ existingEmployerNps: (p.slip.employerNps ?? 0) * 12, grossSalary: p.annualGross, annualBasic: p.annualBasic, employerPf: Math.round(p.annualBasic * 0.12) });
      const nps = c.zeroTax ?? c.max;
      return {
        en: `Two ways. Move your ${rupees(bills / 12)} a month of fuel and phone allowance to SmartPerks (${rupees(
          bills,
        )} a year): tax goes from ${rupees(tax.total)} to ${rupees(withBills.total)}. Or ask HR for ${rupees(
          nps.employerNps,
        )} a year of employer NPS, which takes it to ${rupees(nps.tax)}. AprilSe suggests; you decide.`,
        hi: `दो तरीके हैं। हर महीने के ${rupees(bills / 12)} ईंधन और फ़ोन भत्ते को SmartPerks में ले जाएँ (साल का ${rupees(
          bills,
        )}): टैक्स ${rupees(tax.total)} से ${rupees(withBills.total)} हो जाएगा। या HR से साल का ${rupees(
          nps.employerNps,
        )} कंपनी NPS माँगें, इससे टैक्स ${rupees(nps.tax)} हो जाएगा। AprilSe सुझाव देता है, फ़ैसला आपका।`,
      };
    }
    case "old-regime":
      return p.annualGross <= ZERO_TAX_GROSS
        ? {
            en: `Stay on the new regime. On ${lakhs(p.annualGross)} your tax is already ₹0, and up to ${lakhs(ZERO_TAX_GROSS)} of salary the new regime always wins.`,
            hi: `नई व्यवस्था में ही रहें। ${lakhs(p.annualGross)} पर आपका टैक्स पहले से ₹0 है, और ${lakhs(ZERO_TAX_GROSS)} तक की सैलरी पर नई व्यवस्था हमेशा बेहतर है।`,
          }
        : (() => {
            const c = compareRegimes(p);
            return {
              en: `On ${lakhs(p.annualGross)}, the new regime's tax is ${rupees(c.newTax)} a year. The old regime only wins if your deductions pass ${rupees(
                c.breakEven,
              )} (rent, 80C savings, health insurance, home-loan interest and the ₹50,000 standard deduction). Your payslip shows ${rupees(
                c.fromPayslip,
              )}, so you'd need ${rupees(c.shortBy)} more. Add your rent and savings under 'Old or new' in the Save tab to see both side by side; a CA can confirm.`,
              hi: `${lakhs(p.annualGross)} पर नई व्यवस्था में साल का टैक्स ${rupees(c.newTax)} है। पुरानी व्यवस्था तभी बेहतर है जब आपकी छूट ${rupees(
                c.breakEven,
              )} से ज़्यादा हो (किराया, 80C बचत, स्वास्थ्य बीमा, होम लोन ब्याज और ₹50,000 स्टैंडर्ड डिडक्शन)। आपकी स्लिप में ${rupees(
                c.fromPayslip,
              )} दिखती है, यानी ${rupees(c.shortBy)} और चाहिए। बचत में 'पुरानी या नई' के तहत अपना किराया और बचत जोड़कर दोनों साथ-साथ देखें; CA पुष्टि कर सकता है।`,
            };
          })();
    case "tax-check":
      return { en: `${s.message.en} ${perMonth(s).en}`, hi: `${s.message.hi} ${perMonth(s).hi}` };
    case "how-much-tax":
      return {
        en: `Tax for the year: ${rupees(s.annualTax)} under the new regime. ${perMonth(s).en}`,
        hi: `साल का टैक्स: नई व्यवस्था में ${rupees(s.annualTax)}। ${perMonth(s).hi}`,
      };
    case "yearly": {
      const how = p.slip.annualGrossPrinted
        ? { en: "as printed on your payslip", hi: "जैसा आपकी स्लिप पर छपा है" }
        : p.oneOff
          ? { en: `this month's regular pay × 12, with ${rupees(p.oneOff)} of one-off pay counted once`, hi: `इस महीने की नियमित सैलरी × 12, और ${rupees(p.oneOff)} एक बार की रकम एक ही बार गिनी गई` }
          : { en: "this month's pay × 12", hi: "इस महीने की सैलरी × 12" };
      return {
        en: `Your yearly salary is ${rupees(p.annualGross)}, ${how.en}. Tax on it is ${rupees(s.annualTax)} for the year under the new regime.`,
        hi: `आपकी सालाना सैलरी ${rupees(p.annualGross)} है (${how.hi})। नई व्यवस्था में इस पर साल का टैक्स ${rupees(s.annualTax)} है।`,
      };
    }
    case "take-home": {
      const cuts = p.deductions.filter((d) => d.amount > 0);
      const tds = p.tdsThisMonth > 0;
      const en = [...cuts.map((d) => `${d.label} ${rupees(d.amount)}`), ...(tds ? [`income tax ${rupees(p.tdsThisMonth)}`] : [])];
      const hi = [...cuts.map((d) => `${d.labelHi} ${rupees(d.amount)}`), ...(tds ? [`आयकर ${rupees(p.tdsThisMonth)}`] : [])];
      const pf = cuts.some((d) => d.key === "pf");
      return {
        en: `Your pay this month is ${rupees(s.gross)}. ${en.length ? `Taken off: ${en.join(", ")}.` : "Nothing is taken off."} What reaches your bank: ${rupees(
          s.takeHome,
        )}.${pf ? " PF is still your money, saved for later." : ""}`,
        hi: `इस महीने आपकी सैलरी ${rupees(s.gross)} है। ${hi.length ? `कटौती: ${hi.join(", ")}।` : "कोई कटौती नहीं।"} बैंक में आता है: ${rupees(
          s.takeHome,
        )}।${pf ? " PF फिर भी आपका ही पैसा है, बाद के लिए बचत।" : ""}`,
      };
    }
  }
  if (["about", "about-save", "perks-how", "perks-track", "buckets"].includes(id)) return aboutAnswer(p, id);
  if (id.startsWith("line:")) {
    const line = [...p.earnings, ...p.deductions].find((l) => l.key === id.slice(5));
    if (line)
      return {
        en: `${line.label}: ${rupees(line.amount)} a month on your payslip. ${line.explain}`,
        hi: `${line.labelHi}: आपकी स्लिप पर हर महीने ${rupees(line.amount)}। ${line.explainHi}`,
      };
  }
  return null;
}

const perMonth = (s: ReturnType<typeof paydaySummary>): Answer => ({
  en: `Expected tax a month: ${rupees(s.tds.expectedMonthly)}; cut this month: ${rupees(s.tds.actualMonthly)}.`,
  hi: `हर महीने अनुमानित टैक्स: ${rupees(s.tds.expectedMonthly)}; इस महीने कटा: ${rupees(s.tds.actualMonthly)}।`,
});

// Shown only when live AI couldn't answer and nothing pre-written fits. It says so honestly, without
// suggesting AprilSe only does payslips.
const GENERIC: Answer = {
  en: "I couldn't answer that one just now. Please ask again in a moment. Meanwhile I can explain your payslip and your tax, and what a raise, a bonus, SmartPerks or NPS would do. Try one of the suggested questions.",
  hi: "अभी इसका जवाब नहीं दे पाया। कृपया थोड़ी देर में फिर पूछें। तब तक मैं आपकी सैलरी स्लिप और टैक्स समझा सकता हूँ, और बता सकता हूँ कि बढ़ोतरी, बोनस, SmartPerks या NPS से क्या बदलेगा। ऊपर दिए सवालों में से कोई पूछें।",
};

const KEYWORDS: [RegExp, string][] = [
  [/wrong|mistake|owe none|owe nothing|गलत|बनता ही नहीं/i, "wrong-tds"],
  [/enough tax|too little|less tax|short|पूरा टैक्स/i, "low-tds"],
  [/home-care|outside work|agency|फ़ीस|फीस/i, "refund"],
  [/(smart ?perks|perk)[^]*nps|nps[^]*(smart ?perks|perk)/i, "perks-or-nps"],
  [/smart ?perks|perk|bill|fuel|phone|meal|बिल|ईंधन|फ़ोन/i, "perks"],
  [/nps/i, "nps"],
  [/raise|appraisal|hike|बढ़/i, "raise-tax"],
  [/\bpf\b|esic|provident/i, "pf-esic"],
  [/old regime|regime|old or new|new or old|पुरानी|नई या पुरानी|कौन सी व्यवस्था|टैक्स व्यवस्था/i, "old-regime"],
  [/save|stop paying|cut my|reduce|lower|zero|nil|avoid|बचा|कम कर|शून्य/i, "cut-tax"],
  [/explain|payslip|salary slip|each line|स्लिप|समझा/i, "explain-slip"],
  [/no tax|why.*tax|क्यों नहीं/i, "why-no-tax"],
  [/pay.*tax|have to|आयकर देना|टैक्स देना/i, "pay-tax"],
];

/** Engine answer for "what if my salary were X?" */
function whatIfAnswer(p: Persona, g: number): Answer {
  const t = salaryTax({ grossSalary: g });
  const pay = monthlyPay(p, g).takeHome;
  const lower = t.total > 0;
  return {
    en: `On ${lakhs(g)} a year, AprilSe's tax check gives tax of ${rupees(t.total)} a year (about ${rupees(
      t.monthlyTax,
    )} a month) under the new regime, and take-home of about ${rupees(pay)} a month.${
      lower ? " The structure check shows how SmartPerks or NPS could lower it." : ""
    }`,
    hi: `${lakhs(g)} सालाना पर AprilSe की टैक्स जाँच के हिसाब से नई व्यवस्था में साल का टैक्स ${rupees(t.total)} (हर महीने लगभग ${rupees(
      t.monthlyTax,
    )}) होगा, और हाथ में हर महीने लगभग ${rupees(pay)} आएँगे।${lower ? " सैलरी ढाँचे की जाँच में देखें कि SmartPerks या NPS से यह कैसे घट सकता है।" : ""}`,
  };
}

/** Engine answer for a bonus, a raise or a new salary the employee asked about. */
function scenarioAnswer(p: Persona, w: WhatIf): Answer {
  if (w.kind === "bonus") {
    const today = salaryTax({ grossSalary: p.annualGross }).total;
    const t = salaryTax({ grossSalary: w.gross });
    const extra = Math.max(0, t.total - today);
    return {
      en: `A ${rupees(w.amount)} bonus makes your income this year ${rupees(w.gross)}. AprilSe's tax check gives tax of ${rupees(
        t.total,
      )} for the year, against ${rupees(today)} without it, so the bonus adds ${rupees(extra)} of tax and about ${rupees(
        w.amount - extra,
      )} of it is yours after tax. A bonus is taxed as salary in the year it is paid.`,
      hi: `${rupees(w.amount)} के बोनस से इस साल आपकी आमदनी ${rupees(w.gross)} होगी। AprilSe की टैक्स जाँच के हिसाब से साल का टैक्स ${rupees(
        t.total,
      )} होगा, बोनस के बिना ${rupees(today)}, यानी बोनस पर ${rupees(extra)} टैक्स लगेगा और लगभग ${rupees(
        w.amount - extra,
      )} आपके हाथ में आएँगे। बोनस पर उसी साल सैलरी की तरह टैक्स लगता है।`,
    };
  }
  const base = whatIfAnswer(p, w.gross);
  if (w.kind === "hike-pct")
    return {
      en: `A ${w.pct}% raise takes your salary from ${rupees(p.annualGross)} to ${rupees(w.gross)} a year. ${base.en}`,
      hi: `${w.pct}% बढ़ोतरी से आपकी सैलरी ${rupees(p.annualGross)} से ${rupees(w.gross)} सालाना हो जाएगी। ${base.hi}`,
    };
  if (w.kind === "hike-amount")
    return {
      en: `A raise of ${rupees(w.amount)} takes your salary from ${rupees(p.annualGross)} to ${rupees(w.gross)} a year. ${base.en}`,
      hi: `${rupees(w.amount)} की बढ़ोतरी से आपकी सैलरी ${rupees(p.annualGross)} से ${rupees(w.gross)} सालाना हो जाएगी। ${base.hi}`,
    };
  return base;
}

const LINE_WORDS: [RegExp, string][] = [
  [/dearness|\bda\b|महंगाई|महँगाई/i, "da"],
  [/house rent|\bhra\b|मकान/i, "hra"],
  [/basic|मूल वेतन/i, "basic"],
  [/special|flexi|विशेष/i, "special"],
  [/fuel|conveyance|petrol|ईंधन/i, "fuel"],
  [/phone|mobile|internet|फ़ोन|फोन/i, "phone"],
  [/\bpf\b|provident|भविष्य/i, "pf"],
  [/esic?|state insurance/i, "esic"],
  [/professional tax|\bpt\b|व्यवसाय कर|प्रोफेशनल/i, "pt"],
];

const TAX_RIGHT = /(tax|tds|टैक्स).*(right|correct|\bok\b|okay|wrong|fine|सही|गलत|ग़लत)|is my tax|मेरा टैक्स/i;
const YEARLY = /(yearly|annual|a year|per year).*(salary|pay|income)|(salary|pay|income).*(yearly|annual|a year|per year)|सालाना|साल की सैलरी/i;
const HOW_MUCH_TAX = /how much tax|tax (this|for the|for this) year|tax will i (pay|owe)|कितना टैक्स|टैक्स कितना/i;
const TAKE_HOME = /take[- ]?home|in[- ]?hand|net pay|reach(es)? (my )?bank|हाथ में|इन-हैंड/i;

/** Plain answers from the tax check and the payslip itself, for common questions the suggestions don't cover. */
function payslipAnswer(p: Persona, q: string): Answer | null {
  if (TAX_RIGHT.test(q)) return answerFor(p, "tax-check");
  if (YEARLY.test(q)) return answerFor(p, "yearly");
  if (HOW_MUCH_TAX.test(q)) return answerFor(p, "how-much-tax");
  if (TAKE_HOME.test(q)) return answerFor(p, "take-home");
  for (const [re, key] of LINE_WORDS) {
    const a = re.test(q) && answerFor(p, `line:${key}`);
    if (a) return a;
  }
  return null;
}

/** Topics for typed questions beyond the suggested-question keywords, checked after them. */
const MORE_TOPICS: [RegExp, string][] = [
  [TAKE_HOME, "take-home"],
  [HOW_MUCH_TAX, "how-much-tax"],
  [TAX_RIGHT, "tax-check"],
  [YEARLY, "yearly"],
  ...LINE_WORDS.map(([re, key]): [RegExp, string] => [re, key === "pf" || key === "esic" ? "pf-esic" : `line:${key}`]),
];

const RULE_FIRST = /^(leaving|filing|other-income|labour-codes|job-change|when-ca) |esop|gifts|company-house|employer-loan/;

/** A pre-written answer for a suggested question, or the best keyword match for a typed one. */
export function fallbackAnswer(p: Persona, question: string, lang: Lang, chipId?: string): string {
  if (!chipId || chipId.startsWith("what-if")) {
    const [w] = whatIfsIn(question, p.annualGross);
    if (w) return scenarioAnswer(p, w)[lang];
  }
  // A common general question (ITR, GST, SIPs, credit scores...) gets its general answer.
  const general = chipId ? null : generalAnswer(question);
  if (general) return general[lang];
  // A tax or salary rule AprilSe has on file (its text is in English).
  const rule = chipId ? undefined : rulesFor(question, 1)[0];
  const said = rule && `${lang === "hi" ? `${rule.title.hi}: ` : ""}${rule.rule} ${rule.why}`;
  // Settlement, filing, shares and other income aren't on the payslip, so the rule is the answer.
  if (rule && said && RULE_FIRST.test(`${rule.topic} ${rule.id}`)) return said;
  const typed = chipId ? undefined : topicOf(question, p);
  const tryIds = chipId ? [chipId] : typed && (typed.startsWith("line:") || ABOUT_TOPICS.some(([, id]) => id === typed)) ? [typed] : [];
  for (const [re, id] of KEYWORDS) if (re.test(question)) tryIds.push(id);
  for (const id of tryIds) {
    const a = answerFor(p, id);
    if (a) return a[lang];
  }
  const own = payslipAnswer(p, question)?.[lang];
  if (own) return own;
  if (said) return said;
  return GENERIC[lang];
}

/** The question sent when someone attaches a file without typing anything. */
export const ATTACHMENT_ONLY: Answer = {
  en: "Please look at the file I attached.",
  hi: "कृपया मेरी जोड़ी गई फ़ाइल देखें।",
};

const ATTACHMENT_NOTE: Record<"unavailable" | "unchecked", Answer> = {
  unavailable: {
    en: "Reading attachments needs live AI, which isn't available right now, so I couldn't open your file.",
    hi: "अटैचमेंट पढ़ने के लिए लाइव AI चाहिए, जो अभी उपलब्ध नहीं है, इसलिए मैं आपकी फ़ाइल नहीं खोल पाया।",
  },
  unchecked: {
    en: "I read your file, but my answer had numbers AprilSe couldn't check, so here is AprilSe's own answer.",
    hi: "मैंने आपकी फ़ाइल पढ़ी, पर मेरे जवाब में ऐसे आँकड़े थे जिन्हें AprilSe जाँच नहीं सका, इसलिए यह AprilSe का अपना जवाब है।",
  },
};

const ATTACHMENT_HINT: Answer = {
  en: "Type your question in words and I'll answer from your payslip, or tap Talk to a CA.",
  hi: "अपना सवाल लिखकर पूछें, मैं आपकी सैलरी स्लिप से जवाब दूँगा, या 'CA से बात करें' दबाएँ।",
};

/**
 * The pre-written answer for a question that came with a screenshot, photo or PDF: it says plainly
 * that the file wasn't read (or its answer couldn't be checked), then answers the typed words as usual.
 */
export function attachmentFallback(p: Persona, question: string, lang: Lang, why: "unavailable" | "unchecked", chipId?: string): string {
  const note = ATTACHMENT_NOTE[why][lang];
  const typed = question.trim() !== ATTACHMENT_ONLY.en && question.trim() !== ATTACHMENT_ONLY.hi;
  return `${note} ${typed ? fallbackAnswer(p, question, lang, chipId) : ATTACHMENT_HINT[lang]}`;
}

/** Catches PAN, Aadhaar and OTP-like numbers so they are never sent anywhere. */
export function looksSensitive(text: string): boolean {
  return (
    /\b[A-Z]{5}\d{4}[A-Z]\b/i.test(text) || // PAN
    /\b\d{4}\s?\d{4}\s?\d{4}\b/.test(text) || // Aadhaar
    /\b(otp|pin|password|cvv)\b\D{0,20}\d{4,8}\b/i.test(text) // OTP or PIN shared
  );
}

export const SENSITIVE_REPLY: Answer = {
  en: "Please don't share PAN, Aadhaar, OTPs or passwords here. AprilSe never needs them to answer your questions.",
  hi: "कृपया यहाँ PAN, आधार, OTP या पासवर्ड न लिखें। आपके सवालों के जवाब के लिए AprilSe को इनकी ज़रूरत नहीं होती।",
};

/** Plain answers about AprilSe itself and how SmartPerks works (from SalarySe's own pages), tied to this payslip. */
function aboutAnswer(p: Persona, id: string): Answer | null {
  const s = paydaySummary(p);
  const tax = salaryTax({ grossSalary: p.annualGross }).total;
  switch (id) {
    case "about":
      return {
        en: `AprilSe is a pay and tax coach inside the SalarySe app. It reads your payslip, explains each line in simple words, checks that the right tax is being cut, and shows one step that could save you tax, like SmartPerks or employer NPS. It also shows what a raise or bonus would do. It suggests; you decide. On your payslip: ${s.message.en}`,
        hi: `AprilSe, SalarySe ऐप के अंदर आपका सैलरी और टैक्स कोच है। यह आपकी सैलरी स्लिप पढ़ता है, हर लाइन आसान शब्दों में समझाता है, देखता है कि सही टैक्स कट रहा है, और टैक्स बचाने का एक कदम बताता है, जैसे SmartPerks या कंपनी NPS। यह भी दिखाता है कि बढ़ोतरी या बोनस से क्या बदलेगा। सुझाव AprilSe का, फ़ैसला आपका। आपकी स्लिप पर: ${s.message.hi}`,
      };
    case "about-save": {
      const lead = (en: string, hi: string, a: Answer | null) => (a ? { en: `${en} ${a.en}`, hi: `${hi} ${a.hi}` } : null);
      if (s.tds.status === "wrongly-cut") return lead("First, tax you don't owe:", "पहले, वह टैक्स जो बनता ही नहीं:", answerFor(p, "wrong-tds"));
      if (tax > 0)
        return lead(
          "AprilSe looks at your payslip and shows the ways to cut tax that fit you: SmartPerks first, then employer NPS.",
          "AprilSe आपकी सैलरी स्लिप देखकर टैक्स कम करने के वे तरीके बताता है जो आप पर लागू होते हैं: पहले SmartPerks, फिर कंपनी NPS।",
          answerFor(p, "cut-tax"),
        );
      if (p.raise)
        return lead("Today your tax is ₹0, and AprilSe plans ahead for your raise.", "आज आपका टैक्स ₹0 है, और AprilSe आपकी बढ़ोतरी के लिए पहले से योजना बनाता है।", answerFor(p, "raise-tax"));
      return {
        en: "Your tax is already ₹0, so there is nothing to save right now. AprilSe checks every payslip so tax isn't cut by mistake, and shows what a raise or bonus would change and how to keep tax low.",
        hi: "आपका टैक्स पहले से ₹0 है, इसलिए अभी बचाने को कुछ नहीं है। AprilSe हर सैलरी स्लिप जाँचता है ताकि गलती से टैक्स न कटे, और दिखाता है कि बढ़ोतरी या बोनस से क्या बदलेगा और टैक्स कम कैसे रखें।",
      };
    }
    case "perks-how": {
      const bills = annualBills(p);
      const perks = perksFor(p, p.annualGross);
      const yours =
        tax === 0
          ? { en: " Your tax is already ₹0, so for now it wouldn't save you anything.", hi: " आपका टैक्स पहले से ₹0 है, इसलिए अभी इससे कुछ नहीं बचेगा।" }
          : bills > 0
            ? (() => {
                const after = salaryTax({ grossSalary: p.annualGross, exemptReimbursements: bills }).total;
                return {
                  en: ` For you, moving your ${rupees(bills)} a year of allowances would take tax from ${rupees(tax)} to ${rupees(after)}.`,
                  hi: ` आपके लिए, साल के ${rupees(bills)} के भत्ते इसमें ले जाने से टैक्स ${rupees(tax)} से ${rupees(after)} हो जाएगा।`,
                };
              })()
            : perks
              ? {
                  en: ` For you, ${rupees(perks.amount)} a year of such spends would take tax from ${rupees(tax)} to ${rupees(perks.tax)}.`,
                  hi: ` आपके लिए, साल के ${rupees(perks.amount)} के ऐसे खर्च से टैक्स ${rupees(tax)} से ${rupees(perks.tax)} हो जाएगा।`,
                }
              : { en: "", hi: "" };
      return {
        en: `No wallet, card or bills. You pay as usual by UPI in the SalarySe app, with your own money. SmartPerks spots spends like food, fuel and phone, and that month's payroll pays the same amount of your salary as a tax-free allowance instead of taxed salary. Your pay doesn't go up; less of it goes in tax. Your employer must offer SmartPerks, and spends above its limits stay taxed.${yours.en}`,
        hi: `कोई वॉलेट, कार्ड या बिल नहीं। आप हमेशा की तरह SalarySe ऐप में UPI से अपने पैसे से भुगतान करते हैं। SmartPerks खाने, ईंधन और फ़ोन जैसे खर्च पहचानता है, और उसी महीने की सैलरी में उतनी रकम टैक्स वाली सैलरी की जगह टैक्स-फ़्री भत्ते के रूप में मिलती है। सैलरी नहीं बढ़ती; उसमें से टैक्स कम जाता है। आपकी कंपनी को SmartPerks देना होगा, और सीमा से ऊपर का खर्च टैक्स वाला रहता है।${yours.hi}`,
      };
    }
    case "perks-track":
      return {
        en: "Not for real yet. The Save tab shows a demo: allowance buckets made from your payslip, with made-up spends, the nudge you'd get when you pay by UPI, and a warning when a spend goes over a limit, since spends over it are taxed. Real reminders need SalarySe's payment data (Phase 2), and would only see payments made in the SalarySe app.",
        hi: "असल में अभी नहीं। 'टैक्स घटाएँ' में एक डेमो है: आपकी स्लिप से बनी भत्ता बकेट, बनावटी खर्च के साथ, UPI से भुगतान करते समय मिलने वाली सूचना, और सीमा पार होने पर चेतावनी, क्योंकि सीमा से ऊपर के खर्च पर टैक्स लगता है। असली रिमाइंडर के लिए SalarySe का भुगतान डेटा चाहिए (Phase 2), और यह सिर्फ़ SalarySe ऐप में किए गए भुगतान देख पाएगा।",
      };
    case "buckets": {
      const b = bucketsFor(p);
      const found = foundBuckets(p);
      const named = (lang: "en" | "hi") => found.map((x) => `${x.label[lang]} ${rupees(x.monthly)}`).join(", ");
      const more = found.length
        ? { en: ` Your payslip also has: ${named("en")} a month. Each has its own bucket, but it's paid as salary, so no tax saving is counted.`, hi: ` आपकी स्लिप पर ये भी हैं: हर महीने ${named("hi")}। हर एक की अपनी बकेट है, पर यह सैलरी की तरह मिलता है, इसलिए कोई टैक्स बचत नहीं गिनी गई।` }
        : { en: "", hi: "" };
      const plus = (a: { en: string; hi: string }) => ({ en: a.en + more.en, hi: a.hi + more.hi });
      if (b.kind === "none")
        return plus(b.why === "zero-tax"
          ? {
              en: "You don't need any: your tax is already ₹0, so spending through SmartPerks wouldn't save you anything.",
              hi: "आपको इनकी ज़रूरत नहीं: आपका टैक्स पहले से ₹0 है, इसलिए SmartPerks से खर्च करने पर कुछ नहीं बचेगा।",
            }
          : {
              en: "Your payslip has no allowance that could move to SmartPerks. HR can tell you if your pay can be restructured.",
              hi: "आपकी स्लिप में ऐसा कोई भत्ता नहीं जो SmartPerks में जा सके। HR बता सकता है कि सैलरी का ढाँचा बदल सकता है या नहीं।",
            });
      const list = (lang: "en" | "hi") => b.buckets.map((x) => `${x.label[lang]} ${rupees(x.monthly)}`).join(", ");
      const lead =
        b.kind === "slip"
          ? { en: `From your ${p.month} payslip:`, hi: `आपकी ${p.month} की स्लिप से:` }
          : b.kind === "raise"
            ? { en: `Planned for your raise from ${b.from}:`, hi: `${b.from} से आपकी बढ़ोतरी के लिए:` }
            : { en: "Suggested from your special allowance:", hi: "आपके विशेष भत्ते से सुझाई गई:" };
      return plus({
        en: `${lead.en} ${list("en")} a month. Spend them by UPI in the SalarySe app and SmartPerks makes them tax-free; used fully, your tax goes from ${rupees(
          b.taxBefore,
        )} to ${rupees(b.taxAfter)} a year. See them in the Save tab.`,
        hi: `${lead.hi} हर महीने ${list("hi")}। इन्हें SalarySe ऐप में UPI से खर्च करें, SmartPerks इन्हें टैक्स-फ़्री बना देता है; पूरा इस्तेमाल करने पर साल का टैक्स ${rupees(
          b.taxBefore,
        )} से ${rupees(b.taxAfter)} हो जाता है। 'टैक्स बचाएँ' में देखें।`,
      });
    }
  }
  return null;
}
