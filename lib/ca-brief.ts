// Talk to a CA (demo): the topics, the made-up call times, and the one-page case brief the CA would get,
// so the call can start with the fix. Every number comes from the payslip and the tax rules engine.
import type { ChatAttachment } from "./api-types";
import { lakhs, rupees } from "./format";
import { annualBills, type PaydaySummary } from "./payday";
import type { Lang, Persona } from "./personas";
import { compareRegimes } from "./regime";
import { perksFor } from "./smartperks";
import { RULES, ZERO_TAX_GROSS, npsCheck, raiseImpact, salaryTax } from "./tax";

type W = { en: string; hi: string };

export type CaTopic = "tax-cut" | "regime" | "notice" | "filing" | "job-change" | "other";

export const CA_TOPICS: ({ id: CaTopic } & W)[] = [
  { id: "tax-cut", en: "Tax cut looks wrong", hi: "टैक्स कटौती ग़लत लगती है" },
  { id: "regime", en: "Old or new regime", hi: "पुरानी या नई व्यवस्था" },
  { id: "notice", en: "Notice from the tax department", hi: "आयकर विभाग का नोटिस" },
  { id: "filing", en: "Filing my return", hi: "रिटर्न भरना" },
  { id: "job-change", en: "Job change", hi: "नौकरी बदलना" },
  { id: "other", en: "Something else", hi: "कुछ और" },
];

/** Shorter than this, a CA can't tell what happened. */
export const MIN_DESCRIPTION = 25;

/** A gentle nudge when the question is too thin for a CA to act on, or null when it is enough. */
export function descriptionHint(text: string, lang: Lang): string | null {
  if (text.trim().length >= MIN_DESCRIPTION) return null;
  return lang === "hi"
    ? "थोड़ा और लिखें: क्या हुआ, किस महीने, कितनी रकम?"
    : "Add a little more: what happened, which month, what amount?";
}

/** The topic that fits what the employee asked in chat, or the tax check, if any. */
export function suggestTopic(summary: PaydaySummary, chatTopics: (string | undefined)[]): CaTopic | null {
  const last = [...chatTopics].reverse().find(Boolean);
  if (last && ["wrong-tds", "low-tds", "tax-check", "how-much-tax"].includes(last)) return "tax-cut";
  if (last === "old-regime") return "regime";
  if (last === "refund") return "filing";
  return summary.tds.status !== "ok" ? "tax-cut" : null;
}

/** The employee's latest chat questions, as a start for "Describe your question". */
export function prefillDescription(questions: string[]): string {
  return questions.slice(-2).join(" ").trim().slice(0, 600);
}

/** A made-up call time: a working day (YYYY-MM-DD) and a time (HH:MM, India time). */
export type CaSlot = { id: string; day: string; time: string };

const SLOT_TIMES = ["10:00", "14:00", "17:30"];
const pad = (n: number) => String(n).padStart(2, "0");

/** Demo call times: three a day on the next three working days (Monday to Friday) after `from`. */
export function demoSlots(from: Date): CaSlot[] {
  const out: CaSlot[] = [];
  const d = new Date(from.getFullYear(), from.getMonth(), from.getDate());
  let days = 0;
  while (days < 3) {
    d.setDate(d.getDate() + 1);
    if (d.getDay() === 0 || d.getDay() === 6) continue;
    const day = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
    for (const time of SLOT_TIMES) out.push({ id: `${day}T${time}`, day, time });
    days++;
  }
  return out;
}

/** "Mon, 14 Dec" and "10:00 am" (or the Hindi forms). */
export function slotLabel(slot: CaSlot, lang: Lang): { day: string; time: string } {
  const [y, m, dd] = slot.day.split("-").map(Number);
  const [h, min] = slot.time.split(":").map(Number);
  const when = new Date(y, m - 1, dd, h, min);
  const locale = lang === "hi" ? "hi-IN" : "en-IN";
  return {
    day: when.toLocaleDateString(locale, { weekday: "short", day: "numeric", month: "short" }),
    time: when.toLocaleTimeString(locale, { hour: "numeric", minute: "2-digit", hour12: true }),
  };
}

/** Where the Talk to a CA flow is: what the employee has filled in, step by step. */
export type CaStep = "need" | "time" | "consent" | "done";
export type CaDraft = {
  step: CaStep;
  topic: CaTopic | null;
  description: string;
  /** Files the employee attached for the CA. In the demo they stay on the device; the brief lists their names. */
  files: ChatAttachment[];
  /** True while the description is still the one filled in from the chat. */
  prefilled: boolean;
  /** The demo call times offered, worked out when the flow opened. */
  slots: CaSlot[];
  slot: CaSlot | null;
  /** The employee's questions in the chat so far, for the brief. */
  chatQuestions: string[];
  /** The demo booking reference, once the employee says yes. */
  ref?: string;
};

export type BriefInput = {
  topic: CaTopic | null;
  description: string;
  attachments: string[];
  chatQuestions: string[];
  slot?: CaSlot | null;
  lang: Lang;
};

export type BriefRow = { label: string; value: string };

export type CaBrief = {
  ref: string;
  title: string;
  demoNote: string;
  headings: { about: string; found: string; checked: string; question: string; chat: string; lookFirst: string };
  about: BriefRow[];
  found: string[];
  checked: string[];
  question: BriefRow[];
  chatQuestions: string[];
  lookFirst: string[];
  footer: string;
};

function hash(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193);
  return h >>> 0;
}

/** A short reference for the (demo) booking, the same for the same request. */
export function caRef(p: Persona, slot: CaSlot | null | undefined, description: string): string {
  return `CA-${1000 + (hash(`${p.id}|${slot?.id ?? ""}|${description.trim()}`) % 9000)}`;
}

const STATUS: Record<PaydaySummary["tds"]["status"], W> = {
  ok: { en: "looks right", hi: "सही लगता है" },
  "wrongly-cut": { en: "tax cut although none is owed", hi: "टैक्स कटा, जबकि बनता ही नहीं" },
  "too-high": { en: "more tax cut than needed", hi: "ज़रूरत से ज़्यादा टैक्स कटा" },
  "too-low": { en: "less tax cut than needed", hi: "ज़रूरत से कम टैक्स कटा" },
};

/**
 * The one-page case brief a CA gets before the call (demo): who and which payslip, the tax check,
 * what AprilSe already checked, the employee's question in their words, and what to look at first.
 */
export function caBrief(p: Persona, s: PaydaySummary, input: BriefInput): CaBrief {
  const hi = input.lang === "hi";
  const t = (en: string, h: string) => (hi ? h : en);
  const tax = salaryTax({ grossSalary: p.annualGross });
  const cut = rupees(s.tds.actualMonthly);
  const expected = rupees(s.tds.expectedMonthly);
  const gross = p.annualGross;
  const topic = CA_TOPICS.find((x) => x.id === input.topic);
  const files = input.attachments.filter(Boolean);

  const regime =
    p.regime === "old"
      ? t("Old regime (the payslip says so)", "पुरानी व्यवस्था (स्लिप पर लिखा है)")
      : p.regime === "new"
        ? t("New regime (the payslip says so)", "नई व्यवस्था (स्लिप पर लिखा है)")
        : t("Not on the payslip; AprilSe assumes the new regime", "स्लिप पर नहीं; AprilSe नई व्यवस्था मानता है");

  const about: BriefRow[] = [
    { label: t("First name", "पहला नाम"), value: p.name || t("Not on the payslip", "स्लिप पर नहीं") },
    ...(p.role ? [{ label: t("Job", "नौकरी"), value: p.role }] : []),
    { label: t("Payslip month", "स्लिप का महीना"), value: p.month },
    { label: t("Annual salary", "सालाना सैलरी"), value: `${rupees(gross)} (${lakhs(gross)})` },
    { label: t("Monthly take-home", "हर महीने हाथ में"), value: rupees(s.takeHome) },
    { label: t("Tax cut this month", "इस महीने कटा टैक्स"), value: cut },
    {
      label: t("AprilSe's check expects", "AprilSe की जाँच के हिसाब से"),
      value: t(
        `${expected} a month (${rupees(s.annualTax)} for the year)`,
        `हर महीने ${expected} (साल का ${rupees(s.annualTax)})`,
      ),
    },
    { label: t("Status", "स्थिति"), value: s.message[input.lang] },
    { label: t("Tax regime", "टैक्स व्यवस्था"), value: regime },
  ];

  // Pay lines and benefits on the slip, as the CA would want them listed.
  const found: string[] = [
    ...p.earnings.map((e) => t(`${e.label}: ${rupees(e.amount)} a month`, `${e.labelHi}: हर महीने ${rupees(e.amount)}`)),
    ...p.deductions.map((d) => t(`${d.label} (cut): ${rupees(d.amount)} a month`, `${d.labelHi} (कटौती): हर महीने ${rupees(d.amount)}`)),
  ];
  if (p.slip.employerNps > 0)
    found.push(
      t(
        `Employer NPS: ${rupees(p.slip.employerNps)} a month, paid outside salary`,
        `कंपनी का NPS: हर महीने ${rupees(p.slip.employerNps)}, सैलरी से अलग`,
      ),
    );
  if (p.unclaimedAllowances?.length)
    found.push(
      t(
        `${p.unclaimedAllowances.map((a, i) => (i ? a.label.toLowerCase() : a.label)).join(" and ")} allowance${
          p.unclaimedAllowances.length > 1 ? "s" : ""
        } paid as taxable salary (could move to SmartPerks)`,
        `${p.unclaimedAllowances.map((a) => (a.label === "Fuel" ? "ईंधन" : "फ़ोन")).join(" और ")} भत्ता टैक्स वाली सैलरी में (SmartPerks में जा सकता है)`,
      ),
    );
  if (p.oneOff && p.oneOff > 0)
    found.push(t(`One-off pay this month: ${rupees(p.oneOff)}`, `इस महीने एक बार की रकम: ${rupees(p.oneOff)}`));
  if (p.oneOff && p.oneOff < 0)
    found.push(t(`Unpaid leave this month: ${rupees(-p.oneOff)} taken off`, `इस महीने बिना वेतन छुट्टी: ${rupees(-p.oneOff)} कटे`));
  if (p.raise)
    found.push(
      t(
        `Raise noted: ${rupees(p.raise.newAnnualGross)} a year from ${p.raise.from}`,
        `बढ़ोतरी: ${p.raise.from} से सालाना ${rupees(p.raise.newAnnualGross)}`,
      ),
    );

  // What AprilSe's rules engine already worked out, so the CA doesn't redo it.
  const checked: string[] = [
    t(
      `Tax for the year under the new regime (${RULES.year}): ${rupees(tax.total)}, on taxable income of ${rupees(
        tax.taxableIncome,
      )} after the ${rupees(RULES.standardDeduction)} standard deduction.`,
      `नई व्यवस्था में साल का टैक्स (${RULES.year}): ${rupees(tax.total)}, ${rupees(
        RULES.standardDeduction,
      )} स्टैंडर्ड डिडक्शन के बाद ${rupees(tax.taxableIncome)} की टैक्स योग्य आय पर।`,
    ),
    t(
      `Monthly tax cut: ${cut} this month against about ${expected} expected: ${STATUS[s.tds.status].en}.`,
      `हर महीने की कटौती: इस महीने ${cut}, जबकि लगभग ${expected} बनता है: ${STATUS[s.tds.status].hi}।`,
    ),
  ];
  const c = compareRegimes(p);
  checked.push(
    c.newTax === 0
      ? t(
          `Old or new regime: on ${lakhs(gross)} the new regime's tax is ₹0, so the old regime can't do better.`,
          `पुरानी या नई व्यवस्था: ${lakhs(gross)} पर नई व्यवस्था में टैक्स ₹0 है, इसलिए पुरानी बेहतर नहीं हो सकती।`,
        )
      : t(
          `Old or new regime, from the payslip alone: new regime ${rupees(c.newTax)} a year; the old regime wins only if deductions pass ${rupees(
            c.breakEven,
          )}, and the payslip shows ${rupees(c.fromPayslip)}.`,
          `पुरानी या नई व्यवस्था, सिर्फ़ स्लिप से: नई व्यवस्था में साल का ${rupees(c.newTax)}; पुरानी तभी बेहतर है जब छूट ${rupees(
            c.breakEven,
          )} से ज़्यादा हो, और स्लिप में ${rupees(c.fromPayslip)} दिखती है।`,
        ),
  );
  if (tax.total > 0) {
    // The same SmartPerks amount the chat and the SmartPerks check use: the payslip's fuel and phone allowances when it has them.
    const bills = annualBills(p);
    const perks = bills
      ? { amount: bills, tax: salaryTax({ grossSalary: gross, exemptReimbursements: bills }).total }
      : perksFor(p, gross);
    const nps = npsCheck({
      existingEmployerNps: (p.slip.employerNps ?? 0) * 12,
      grossSalary: gross,
      annualBasic: p.annualBasic,
      employerPf: Math.round(p.annualBasic * 0.12),
    });
    const o = nps.zeroTax ?? nps.max;
    if (perks)
      checked.push(
        t(
          `SmartPerks: ${rupees(perks.amount)} a year of tax-free allowances would take tax from ${rupees(tax.total)} to ${rupees(perks.tax)}.`,
          `SmartPerks: साल के ${rupees(perks.amount)} टैक्स-फ़्री भत्तों से टैक्स ${rupees(tax.total)} से ${rupees(perks.tax)} हो जाएगा।`,
        ),
      );
    if (o.employerNps > 0)
      checked.push(
        t(
          `Employer NPS: ${rupees(o.employerNps)} a year would take tax to ${rupees(o.tax)}.`,
          `कंपनी NPS: साल के ${rupees(o.employerNps)} से टैक्स ${rupees(o.tax)} हो जाएगा।`,
        ),
      );
  }
  if (p.raise) {
    const r = raiseImpact(gross, p.raise.newAnnualGross);
    checked.push(
      t(
        `After the raise: tax ${rupees(r.after.total)} a year on ${lakhs(p.raise.newAnnualGross)}.`,
        `बढ़ोतरी के बाद: ${lakhs(p.raise.newAnnualGross)} पर साल का टैक्स ${rupees(r.after.total)}।`,
      ),
    );
  }

  const slot = input.slot ? slotLabel(input.slot, input.lang) : null;
  const question: BriefRow[] = [
    { label: t("Topic", "विषय"), value: topic ? topic[input.lang] : t("Not picked", "नहीं चुना") },
    { label: t("In their words", "उनके शब्दों में"), value: input.description.trim() || t("Not given", "नहीं लिखा") },
    { label: t("Attachments", "अटैचमेंट"), value: files.length ? files.join(", ") : t("None", "कोई नहीं") },
    ...(slot ? [{ label: t("Call (demo)", "कॉल (डेमो)"), value: `${slot.day}, ${slot.time}` }] : []),
  ];

  return {
    ref: caRef(p, input.slot, input.description),
    title: t("Case brief for the CA", "CA के लिए केस ब्रीफ़"),
    demoNote: t(
      "Demo: no real CA is booked and nothing is sent. This is what the CA would get.",
      "डेमो: कोई असली CA बुक नहीं होता और कुछ भी भेजा नहीं जाता। CA को यही मिलेगा।",
    ),
    headings: {
      about: t("Person and payslip", "व्यक्ति और सैलरी स्लिप"),
      found: t("Pay lines and benefits found", "स्लिप में मिली सैलरी लाइनें और लाभ"),
      checked: t("What AprilSe already checked", "AprilSe ने क्या जाँच लिया है"),
      question: t("Their question", "उनका सवाल"),
      chat: t("Questions they asked in chat", "चैट में पूछे गए सवाल"),
      lookFirst: t("What the CA should look at first", "CA पहले क्या देखे"),
    },
    about,
    found,
    checked,
    question,
    chatQuestions: input.chatQuestions.filter((q) => q.trim()).slice(-5),
    lookFirst: lookFirst(p, s, input, c, files),
    footer: t(
      `Prepared by AprilSe from the payslip and its tax rules engine. Figures are estimates for ${RULES.year}, for the CA to confirm. No PAN, Aadhaar or bank details are included.`,
      `AprilSe ने सैलरी स्लिप और अपने टैक्स नियम इंजन से तैयार किया। आँकड़े ${RULES.year} के अनुमान हैं, CA पुष्टि करें। इसमें PAN, आधार या बैंक जानकारी नहीं है।`,
    ),
  };
}

/** The few things a CA should open first, from the tax check and the topic, most important first. */
function lookFirst(p: Persona, s: PaydaySummary, input: BriefInput, c: ReturnType<typeof compareRegimes>, files: string[]): string[] {
  const t = (en: string, h: string) => (input.lang === "hi" ? h : en);
  const cut = rupees(s.tds.actualMonthly);
  const expected = rupees(s.tds.expectedMonthly);
  const gross = p.annualGross;
  const out: string[] = [];

  if (p.regime === "old")
    out.push(
      t(
        "The payslip says old regime, which AprilSe can't fully check: compare old and new with the employee's rent, 80C savings, health insurance and home-loan interest.",
        "स्लिप पर पुरानी व्यवस्था लिखी है, जिसे AprilSe पूरा नहीं जाँच सकता: किराया, 80C बचत, स्वास्थ्य बीमा और होम लोन ब्याज के साथ पुरानी और नई की तुलना करें।",
      ),
    );
  else if (s.tds.status === "wrongly-cut")
    out.push(
      t(
        `Tax of ${cut} was cut this month, but tax for the year works out to ₹0 on ${lakhs(gross)}. Check the regime and declaration the employer has, and how the tax already cut comes back (a refund when the return is filed).`,
        `इस महीने ${cut} टैक्स कटा, जबकि ${lakhs(gross)} पर साल का टैक्स ₹0 बनता है। देखें कि कंपनी के पास कौन सी व्यवस्था और डिक्लेरेशन है, और कटा टैक्स कैसे वापस मिलेगा (रिटर्न भरने पर रिफ़ंड)।`,
      ),
    );
  else if (s.tds.status === "too-high")
    out.push(
      t(
        `More tax cut than expected: ${cut} this month against about ${expected}. Check the employer's TDS working and the declarations it used.`,
        `उम्मीद से ज़्यादा टैक्स कटा: इस महीने ${cut}, जबकि लगभग ${expected} बनता है। कंपनी का TDS हिसाब और इस्तेमाल किए गए डिक्लेरेशन देखें।`,
      ),
    );
  else if (s.tds.status === "too-low")
    out.push(
      t(
        `Less tax cut than expected: ${cut} this month against about ${expected}. Check whether the employer will catch up by March, or the rest is due when the return is filed.`,
        `उम्मीद से कम टैक्स कटा: इस महीने ${cut}, जबकि लगभग ${expected} बनता है। देखें कि कंपनी मार्च तक बाकी काटेगी या रिटर्न भरते समय देना होगा।`,
      ),
    );
  else if (input.topic === "tax-cut")
    out.push(
      t(
        `The employee feels the tax cut is wrong, but AprilSe's check says it looks right (${cut} against about ${expected}). Walk them through the employer's TDS working.`,
        `कर्मचारी को कटौती ग़लत लगती है, पर AprilSe की जाँच में यह सही है (${cut}, जबकि लगभग ${expected} बनता है)। उन्हें कंपनी का TDS हिसाब समझाएँ।`,
      ),
    );

  if (input.topic === "regime" && p.regime !== "old")
    out.push(
      c.newTax === 0
        ? t(
            `Old or new regime: on ${lakhs(gross)} the new regime's tax is ₹0, so confirm the employee stays on it.`,
            `पुरानी या नई व्यवस्था: ${lakhs(gross)} पर नई व्यवस्था में टैक्स ₹0 है, इसलिए पुष्टि करें कि वे इसी में रहें।`,
          )
        : t(
            `Old or new regime: the old regime wins only if deductions pass ${rupees(c.breakEven)}, and the payslip shows ${rupees(
              c.fromPayslip,
            )}. Ask for rent, 80C savings, health insurance and home-loan details.`,
            `पुरानी या नई व्यवस्था: पुरानी तभी बेहतर है जब छूट ${rupees(c.breakEven)} से ज़्यादा हो, और स्लिप में ${rupees(
              c.fromPayslip,
            )} दिखती है। किराया, 80C बचत, स्वास्थ्य बीमा और होम लोन की जानकारी माँगें।`,
          ),
    );
  if (input.topic === "notice")
    out.push(
      t(
        `A notice from the tax department: find the section, the deadline to reply and any amount demanded first${files.length ? " (see the attachments)" : ""}.`,
        `आयकर विभाग का नोटिस: पहले धारा, जवाब की आख़िरी तारीख़ और माँगी गई रकम देखें${files.length ? " (अटैचमेंट देखें)" : ""}।`,
      ),
    );
  if (input.topic === "filing")
    out.push(
      t(
        "Filing the return: confirm the right ITR form, match Form 130 (earlier 16) with AIS and Form 168 (earlier 26AS), and check for any refund due.",
        "रिटर्न भरना: सही ITR फ़ॉर्म तय करें, Form 130 (पहले 16) को AIS और Form 168 (पहले 26AS) से मिलाएँ, और देखें कि कोई रिफ़ंड बनता है या नहीं।",
      ),
    );
  if (input.topic === "job-change")
    out.push(
      t(
        "Job change: two employers in one year can cut too little tax. Collect both employers' Form 130 (earlier 16) and check the earlier salary was declared to the new employer.",
        "नौकरी बदली: एक साल में दो कंपनियाँ हों तो टैक्स कम कट सकता है। दोनों कंपनियों का Form 130 (पहले 16) लें और देखें कि पिछली सैलरी नई कंपनी को बताई गई है।",
      ),
    );
  if (p.oneOff && p.oneOff > 0)
    out.push(
      t(
        `This month includes ${rupees(p.oneOff)} of one-off pay: check its extra tax was cut this month.`,
        `इस महीने ${rupees(p.oneOff)} की एक बार की रकम है: देखें कि उसका अतिरिक्त टैक्स इसी महीने कटा।`,
      ),
    );
  if (p.outsideWork)
    out.push(
      t(
        `TDS of ${rupees(p.outsideWork.tdsCut)} on outside fees of ${rupees(p.outsideWork.fees)} can come back when the return is filed.`,
        `बाहर के काम की ${rupees(p.outsideWork.fees)} फ़ीस पर कटा ${rupees(p.outsideWork.tdsCut)} TDS रिटर्न भरने पर वापस मिल सकता है।`,
      ),
    );
  if (p.raise && gross <= ZERO_TAX_GROSS && p.raise.newAnnualGross > ZERO_TAX_GROSS)
    out.push(
      t(
        `The raise to ${lakhs(p.raise.newAnnualGross)} from ${p.raise.from} crosses the ₹0-tax line: plan next year's tax (SmartPerks or employer NPS).`,
        `${p.raise.from} से ${lakhs(p.raise.newAnnualGross)} की बढ़ोतरी ₹0 टैक्स की सीमा पार करती है: अगले साल के टैक्स की योजना बनाएँ (SmartPerks या कंपनी NPS)।`,
      ),
    );
  if (files.length && input.topic !== "notice")
    out.push(t(`Open the attached files first: ${files.join(", ")}.`, `पहले जोड़ी गई फ़ाइलें देखें: ${files.join(", ")}।`));
  if (!out.length)
    out.push(
      t(
        "AprilSe's check found nothing unusual on the payslip, so start from the employee's question above.",
        "AprilSe की जाँच में स्लिप पर कुछ असामान्य नहीं मिला, इसलिए ऊपर दिए कर्मचारी के सवाल से शुरू करें।",
      ),
    );
  return out.slice(0, 4);
}
