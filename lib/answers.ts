// Suggested questions for the chat, and pre-written answers built from the engine's numbers.
// The pre-written answers show when live AI is off, fails, or fails the number check.
import { whatIfsIn, type WhatIf } from "./facts";
import { lakhs, rupees } from "./format";
import { payslipExplanation } from "./explain";
import { annualBasicAt, annualBills, monthlyPay, paydaySummary } from "./payday";
import type { Lang, Persona } from "./personas";
import { ZERO_TAX_GROSS, npsCheck, perksOption, raiseImpact, salaryTax } from "./tax";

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
    { id: "what-if", en: `What would my tax be at ${lakhs(whatIfSalary(p))}?`, hi: `${lakhs(whatIfSalary(p))} पर मेरा टैक्स कितना होगा?` },
    p.annualGross <= ZERO_TAX_GROSS && { id: "old-regime", en: "Should I pick the old tax regime?", hi: "क्या मुझे पुरानी टैक्स व्यवस्था चुननी चाहिए?" },
  ];
  const seen = new Set<string>();
  return all.filter((c): c is Chip => Boolean(c) && !seen.has((c as Chip).id) && Boolean(seen.add((c as Chip).id)));
}

/** A salary about a fifth higher (or the raise, plus a bit more), for the "what if" question. */
const whatIfSalary = (p: Persona) => Math.round(((p.raise?.newAnnualGross ?? p.annualGross) * 1.2) / 10_000) * 10_000;

/** After each answer, the questions people usually ask next. */
const FOLLOW: Record<string, string[]> = {
  "why-no-tax": ["raise-tax", "what-if", "perks-or-nps"],
  "raise-tax": ["perks-or-nps", "nps", "what-if"],
  "perks-or-nps": ["perks", "nps", "old-regime"],
  "cut-tax": ["perks", "nps", "old-regime"],
  perks: ["nps", "cut-tax", "old-regime"],
  nps: ["perks", "perks-or-nps", "old-regime"],
  "wrong-tds": ["pay-tax", "explain-slip", "what-if"],
  "low-tds": ["perks-or-nps", "cut-tax", "nps"],
  "pf-esic": ["pay-tax", "explain-slip", "what-if"],
  "pay-tax": ["pf-esic", "explain-slip", "what-if"],
  "explain-slip": ["pf-esic", "why-no-tax", "cut-tax"],
  "old-regime": ["perks-or-nps", "nps", "what-if"],
  "what-if": ["perks-or-nps", "raise-tax", "old-regime"],
};

/**
 * The next three suggestions: questions not asked yet, with the usual follow-ups to the last one first.
 * Before anything is asked, these are the first three for the payslip.
 */
export function followUps(p: Persona, asked: string[], last?: string): Chip[] {
  const pool = allChipsFor(p).filter((c) => !asked.includes(c.id));
  const prefer = (last && FOLLOW[last]) || [];
  const first = prefer.map((id) => pool.find((c) => c.id === id)).filter((c): c is Chip => Boolean(c));
  return [...first, ...pool.filter((c) => !prefer.includes(c.id))].slice(0, 3);
}

/** Which suggested question a typed question is closest to, if any. */
export function topicOf(question: string): string | undefined {
  // Any salary will do here: this only asks whether the question is a what-if.
  if (whatIfsIn(question, 1_00_000).length) return "what-if";
  return KEYWORDS.find(([re]) => re.test(question))?.[1];
}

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
      const perks = perksOption({ grossSalary: g });
      if (!perks || c.withoutNps.total === 0)
        return {
          en: "Your tax is already ₹0, so neither will save tax. SmartPerks can still make everyday spends easier, and NPS is an option for retirement.",
          hi: "आपका टैक्स पहले से ₹0 है, इसलिए किसी से टैक्स नहीं बचेगा। SmartPerks रोज़ के खर्च आसान कर सकता है, और NPS रिटायरमेंट का विकल्प है।",
        };
      const o = c.zeroTax ?? c.max;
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
        : {
            en: `Above ${lakhs(ZERO_TAX_GROSS)}, it depends on your rent, home loan and investments, so a CA should compare both with your numbers. Tap 'Talk to a CA'. Either way, SmartPerks can lower your tax in the new regime.`,
            hi: `${lakhs(ZERO_TAX_GROSS)} से ऊपर यह आपके किराए, होम लोन और निवेश पर निर्भर है, इसलिए CA आपके आँकड़ों से दोनों की तुलना करे। 'CA से बात करें' दबाएँ। नई व्यवस्था में SmartPerks से टैक्स कम हो सकता है।`,
          };
  }
  return null;
}

const GENERIC: Answer = {
  en: "I can't work that one out from your payslip. I can explain your payslip and your tax, and what a raise, a bonus, SmartPerks or NPS would do; for anything else, tap Talk to a CA. Try one of the suggested questions.",
  hi: "यह मैं आपकी सैलरी स्लिप से नहीं निकाल सकता। मैं आपकी सैलरी स्लिप और टैक्स समझा सकता हूँ, और बता सकता हूँ कि बढ़ोतरी, बोनस, SmartPerks या NPS से क्या बदलेगा; बाकी के लिए 'CA से बात करें' दबाएँ। ऊपर दिए सवालों में से कोई पूछें।",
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
  [/old regime|पुरानी/i, "old-regime"],
  [/save|stop paying|cut my|reduce|lower|zero|nil|avoid|बचा|कम कर|शून्य/i, "cut-tax"],
  [/explain|payslip|salary slip|each line|स्लिप|समझा/i, "explain-slip"],
  [/no tax|why.*tax|क्यों नहीं/i, "why-no-tax"],
  [/pay.*tax|have to|आयकर देना|टैक्स देना/i, "pay-tax"],
];

/** Engine answer for "what if my salary were X?" */
function whatIfAnswer(p: Persona, g: number): Answer {
  const t = salaryTax({ grossSalary: g });
  const pay = monthlyPay(p, g).takeHome;
  return {
    en: `On ${lakhs(g)} a year, AprilSe's tax check gives tax of ${rupees(t.total)} a year (about ${rupees(
      t.monthlyTax,
    )} a month) under the new regime, and take-home of about ${rupees(pay)} a month. The structure check shows how SmartPerks or NPS could lower it.`,
    hi: `${lakhs(g)} सालाना पर AprilSe की टैक्स जाँच के हिसाब से नई व्यवस्था में साल का टैक्स ${rupees(t.total)} (हर महीने लगभग ${rupees(
      t.monthlyTax,
    )}) होगा, और हाथ में हर महीने लगभग ${rupees(pay)} आएँगे। सैलरी ढाँचे की जाँच में देखें कि SmartPerks या NPS से यह कैसे घट सकता है।`,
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

/** Plain answers from the tax check and the payslip itself, for common questions the suggestions don't cover. */
function payslipAnswer(p: Persona, q: string): Answer | null {
  const s = paydaySummary(p);
  const perMonth = { en: `Expected tax a month: ${rupees(s.tds.expectedMonthly)}; cut this month: ${rupees(s.tds.actualMonthly)}.`, hi: `हर महीने अनुमानित टैक्स: ${rupees(s.tds.expectedMonthly)}; इस महीने कटा: ${rupees(s.tds.actualMonthly)}।` };
  if (/(tax|tds|टैक्स).*(right|correct|\bok\b|okay|wrong|fine|सही|गलत|ग़लत)|is my tax|मेरा टैक्स/i.test(q))
    return { en: `${s.message.en} ${perMonth.en}`, hi: `${s.message.hi} ${perMonth.hi}` };
  if (/(yearly|annual|a year|per year).*(salary|pay|income)|(salary|pay|income).*(yearly|annual|a year|per year)|सालाना|साल की सैलरी/i.test(q)) {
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
  if (/how much tax|tax (this|for the|for this) year|tax will i (pay|owe)|कितना टैक्स|टैक्स कितना/i.test(q))
    return {
      en: `Tax for the year: ${rupees(s.annualTax)} under the new regime. ${perMonth.en}`,
      hi: `साल का टैक्स: नई व्यवस्था में ${rupees(s.annualTax)}। ${perMonth.hi}`,
    };
  for (const [re, key] of LINE_WORDS) {
    if (!re.test(q)) continue;
    const line = [...p.earnings, ...p.deductions].find((l) => l.key === key);
    if (line)
      return {
        en: `${line.label}: ${rupees(line.amount)} a month on your payslip. ${line.explain}`,
        hi: `${line.labelHi}: आपकी स्लिप पर हर महीने ${rupees(line.amount)}। ${line.explainHi}`,
      };
  }
  return null;
}

/** A pre-written answer for a suggested question, or the best keyword match for a typed one. */
export function fallbackAnswer(p: Persona, question: string, lang: Lang, chipId?: string): string {
  if (!chipId || chipId === "what-if") {
    const [w] = whatIfsIn(question, p.annualGross);
    if (w) return scenarioAnswer(p, w)[lang];
  }
  const tryIds = chipId ? [chipId] : [];
  for (const [re, id] of KEYWORDS) if (re.test(question)) tryIds.push(id);
  for (const id of tryIds) {
    const a = answerFor(p, id);
    if (a) return a[lang];
  }
  return payslipAnswer(p, question)?.[lang] ?? GENERIC[lang];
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
