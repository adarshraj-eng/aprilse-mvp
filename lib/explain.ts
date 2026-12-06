// Pre-written explanations built from the engine's numbers.
// They show when live AI is off or fails, so the demo never breaks.
import { lakhs, rupees } from "./format";
import type { PaydaySummary } from "./payday";
import type { Lang, Persona } from "./personas";
import type { WorkingKey } from "./tax";

/** Hindi labels for the "Show the working" lines. */
export const WORKING_HI: Record<WorkingKey, string> = {
  salary: "साल की सैलरी",
  bills: "घटाएँ: टैक्स-फ़्री भत्ते (SmartPerks)",
  std: "घटाएँ: स्टैंडर्ड डिडक्शन",
  nps: "घटाएँ: कंपनी का NPS योगदान",
  other: "जोड़ें: अन्य आय",
  taxable: "टैक्स योग्य आय",
  slab: "स्लैब के हिसाब से टैक्स",
  rebate: "घटाएँ: छूट (रिबेट)",
  relief: "घटाएँ: मार्जिनल रिलीफ",
  surcharge: "जोड़ें: सरचार्ज",
  cess: "जोड़ें: 4% स्वास्थ्य और शिक्षा सेस",
  total: "साल का टैक्स",
};

export const WORKING_NOTE_HI: Partial<Record<WorkingKey, string>> = {
  rebate: "टैक्स योग्य आय ₹12 लाख या कम है",
  relief: "टैक्स ₹12 लाख से ऊपर की आय से ज़्यादा नहीं हो सकता",
};

const DEDUCTION_PHRASE: Record<string, { en: (a: string) => string; hi: (a: string) => string }> = {
  pf: { en: (a) => `${a} went to your PF, which is your savings`, hi: (a) => `${a} आपके PF में गए, जो आपकी बचत है` },
  pt: { en: (a) => `${a} is professional tax, a small state tax`, hi: (a) => `${a} प्रोफेशनल टैक्स है, एक छोटा राज्य टैक्स` },
  esic: { en: (a) => `${a} is ESIC, your health cover`, hi: (a) => `${a} ESIC है, आपका स्वास्थ्य बीमा` },
};

/** A short plain-language read of this month's payslip. */
export function payslipExplanation(p: Persona, s: PaydaySummary, lang: Lang): string {
  const parts = p.deductions
    .filter((d) => DEDUCTION_PHRASE[d.key])
    .map((d) => DEDUCTION_PHRASE[d.key][lang](rupees(d.amount)));
  const joined = lang === "hi" ? parts.join(", ") : parts.join(", and ");
  const salary = lakhs(p.annualGross);
  const cut = rupees(s.tds.actualMonthly);
  const year = rupees(s.annualTax);

  let tax: string;
  if (lang === "hi") {
    if (s.tds.status === "wrongly-cut")
      tax = `इस महीने ${cut} आयकर कटा, लेकिन ${salary} सालाना पर आपकी टैक्स योग्य आय ₹12 लाख से कम है, इसलिए टैक्स ₹0 बनता है। HR से पूछें; नहीं तो रिटर्न भरकर यह वापस मिलेगा।`;
    else if (s.annualTax === 0)
      tax = `कोई आयकर नहीं कटा, और यह सही है: ${salary} सालाना पर आपकी टैक्स योग्य आय ₹12 लाख से कम है, इसलिए टैक्स ₹0 है।`;
    else tax = `${cut} आयकर कटा, जो साल के लगभग ${year} टैक्स के हिसाब से है।`;
    return `इस महीने आपके हाथ में ${rupees(s.takeHome)} आए। ${joined}। ${tax}`;
  }
  if (s.tds.status === "wrongly-cut")
    tax = `${cut} of income tax was cut, but on ${salary} a year your taxable income is under ₹12 lakh, so your tax is ₹0. Ask HR; if it isn't fixed, you get it back by filing your return.`;
  else if (s.annualTax === 0)
    tax = `No income tax was cut, and that's right: on ${salary} a year your taxable income stays under ₹12 lakh, so your tax is ₹0.`;
  else if (s.tds.status === "ok")
    tax = `${cut} of income tax was cut, in line with about ${year} for the year.`;
  else tax = `${cut} of income tax was cut; about ${rupees(s.tds.expectedMonthly)} a month would match your ${year} for the year.`;
  return `This month you take home ${rupees(s.takeHome)}. ${joined}. ${tax}`;
}

/** The note AprilSe drafts for HR after the employee approves a SmartPerks or NPS change. */
export function hrRequestText(
  p: Persona,
  monthly: number,
  annualGross: number,
  from: string,
  kind: "perks" | "nps" = "nps",
): string {
  const what =
    kind === "perks"
      ? `move part of my special allowance into SmartPerks (meals, fuel and phone) from ${from}: ${rupees(monthly)} a month (${rupees(
          monthly * 12,
        )} a year)`
      : `start the employer NPS contribution from ${from}: ${rupees(monthly)} a month (${rupees(
          monthly * 12,
        )} a year), moved from my special allowance`;
  return `Hi HR team, I'd like to ${what}, so my total pay stays ${lakhs(annualGross)}. Please confirm the change in payroll. Thanks${p.name ? `, ${p.name}` : ""}`;
}

/** The note AprilSe drafts for HR when tax is being cut although none is owed. */
export function hrTdsText(p: Persona, monthlyCut: number): string {
  return `Hi HR team, my salary is ${lakhs(p.annualGross)} a year, so under the new tax regime my income tax is ₹0. ${rupees(
    monthlyCut,
  )} of TDS was cut this month. Please stop the monthly TDS and confirm my tax declaration shows the new regime. Thanks${
    p.name ? `, ${p.name}` : ""
  }`;
}
