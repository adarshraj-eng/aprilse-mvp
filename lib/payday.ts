// Builds the Home / Payday card from a persona's payslip and the tax engine.
import { lakhs, rupees } from "./format";
import { regularEarnings, type Persona } from "./personas";
import { printedSwitchTds } from "./switch";
import { perksFor } from "./smartperks";
import { ZERO_TAX_GROSS, checkTds, npsCheck, raiseImpact, salaryTax, type TdsCheck } from "./tax";

/** Every screen. Which of the four tabs each sits in is in lib/nav.ts. */
export type Screen = "home" | "payslip" | "year" | "passport" | "save" | "regime" | "plan" | "ask" | "foryou" | "switch" | "leaving";
export type CheckColour = "green" | "amber" | "red";

export type Bilingual = { en: string; hi: string };

export type PaydaySummary = {
  gross: number;
  deductions: number;
  takeHome: number;
  annualTax: number;
  tds: TdsCheck;
  colour: CheckColour;
  message: Bilingual;
  step: { title: Bilingual; body: Bilingual; screen: Screen } | null;
};

export const sum = (xs: { amount: number }[]) => xs.reduce((t, x) => t + x.amount, 0);

export type MonthLine = { key: string; label: string; labelHi: string; amount: number };

export type MonthlyPay = {
  annualGross: number;
  employerNps: number;
  earnings: MonthLine[]; // paid in cash
  npsMonthly: number; // paid into the NPS account, not in cash
  perksMonthly: number; // paid as SmartPerks allowances when spent by UPI, not in cash
  deductions: MonthLine[];
  tds: number;
  cashGross: number;
  takeHome: number;
  annualTax: number;
};

const ESIC_WAGE_LIMIT = 21_000;

/**
 * A projected payslip for any yearly salary, keeping the person's structure:
 * basic and HRA scale with pay, fixed allowances (fuel, phone) stay the same,
 * and the flexible allowance takes the rest, minus any employer NPS or SmartPerks.
 * SmartPerks comes first out of fixed allowances (fuel, phone), then the flexible allowance.
 */
export function monthlyPay(p: Persona, annualGross: number, employerNps = 0, smartPerks = 0): MonthlyPay {
  const monthlyGross = Math.round(annualGross / 12);
  // A normal month's lines: no bonus, no reimbursements, full-month amounts.
  const lines = regularEarnings(p);
  const share = (key: string) => {
    const amount = lines.filter((e) => e.key === key).reduce((t, e) => t + e.amount, 0);
    return (amount * 12) / p.annualGross;
  };
  const fixedKeys = ["fuel", "phone"];
  // The flexible line absorbs raises and moves to NPS or SmartPerks.
  const flexKey = ["special", "other", "hra", "basic"].find((k) => lines.some((e) => e.key === k)) ?? "special";
  const npsMonthly = Math.round(employerNps / 12);
  const perksMonthly = Math.round(smartPerks / 12);
  let perksLeft = perksMonthly;

  const amounts: Record<string, number> = {};
  for (const e of lines) {
    if (fixedKeys.includes(e.key)) {
      const moved = Math.min(e.amount, perksLeft);
      perksLeft -= moved;
      amounts[e.key] = e.amount - moved;
    }
    else if (e.key !== flexKey) amounts[e.key] = Math.round((annualGross * share(e.key)) / 12);
  }
  const used = Object.values(amounts).reduce((t, a) => t + a, 0);
  amounts[flexKey] = Math.max(0, monthlyGross - used - npsMonthly - perksMonthly);

  const earnings = lines
    .filter((e, i) => lines.findIndex((x) => x.key === e.key) === i)
    .map((e) => ({ key: e.key, label: e.label, labelHi: e.labelHi, amount: amounts[e.key] }));
  const cashGross = sum(earnings);
  const basic = amounts.basic ?? 0;

  const deductions: MonthLine[] = [];
  const pf = p.deductions.find((d) => d.key === "pf");
  if (pf) {
    // PF follows basic when the slip cuts 12% of it; a capped PF (such as ₹1,800) stays as it is.
    const slipBasic = p.earnings.find((e) => e.key === "basic")?.amount ?? 0;
    // (PF on a short month follows that month's basic, so the 12% test uses the slip's own basic.)
    const at12 = slipBasic > 0 && Math.abs(pf.amount / slipBasic - 0.12) < 0.005;
    deductions.push({ key: "pf", label: pf.label, labelHi: pf.labelHi, amount: at12 ? Math.round(basic * 0.12) : pf.amount });
  }
  const esic = p.deductions.find((d) => d.key === "esic");
  if (esic && cashGross <= ESIC_WAGE_LIMIT)
    deductions.push({ key: "esic", label: esic.label, labelHi: esic.labelHi, amount: Math.round(cashGross * 0.0075) });
  const pt = p.deductions.find((d) => d.key === "pt");
  if (pt) deductions.push({ key: "pt", label: pt.label, labelHi: pt.labelHi, amount: pt.amount });
  for (const d of p.deductions.filter((x) => x.key === "other"))
    deductions.push({ key: d.key, label: d.label, labelHi: d.labelHi, amount: d.amount });

  const tax = salaryTax({ grossSalary: annualGross, employerNps, exemptReimbursements: smartPerks });
  return {
    annualGross,
    employerNps,
    earnings,
    npsMonthly,
    perksMonthly,
    deductions,
    tds: tax.monthlyTax,
    cashGross,
    takeHome: cashGross - sum(deductions) - tax.monthlyTax,
    annualTax: tax.total,
  };
}

/** Basic pay for the year at a given salary, keeping the person's basic share. */
export function annualBasicAt(p: Persona, annualGross: number): number {
  return Math.round((annualGross * p.annualBasic) / p.annualGross);
}

export function annualBills(p: Persona): number {
  return (p.unclaimedAllowances ?? []).reduce((t, a) => t + a.monthly * 12, 0);
}

/** The short label on the status chip: what is actually going on, not just the colour. */
export function statusLabel(p: Persona, s: PaydaySummary): Bilingual {
  if (p.regime === "old") return { en: "Old regime", hi: "पुरानी व्यवस्था" };
  if (s.tds.status === "wrongly-cut") return { en: "Check tax cut", hi: "टैक्स जाँचें" };
  if (s.tds.status === "too-low") return { en: "Tax due later", hi: "टैक्स बाद में कटेगा" };
  if (s.tds.status === "too-high") return { en: "Extra tax cut", hi: "ज़्यादा टैक्स कटा" };
  return s.colour === "amber" ? { en: "Money to save", hi: "पैसा बचेगा" } : { en: "Tax OK", hi: "टैक्स ठीक" };
}

export function paydaySummary(p: Persona): PaydaySummary {
  const gross = sum(p.earnings);
  const deductions = sum(p.deductions) + p.tdsThisMonth;
  const tax = salaryTax({ grossSalary: p.annualGross });
  // A bonus this month: its extra tax is expected this month, the rest spread over the year.
  const regularTax = p.oneOff ? salaryTax({ grossSalary: p.annualGross - p.oneOff }).total : tax.total;
  // A joiner whose payslip prints the old job's pay and tax: the right cut here is the year's tax on both
  // jobs, less what the old job cut, spread over the months at this job.
  const switched = printedSwitchTds(p.slip);
  const checked = switched
    ? checkTds(switched.yearTax, p.tdsThisMonth, 0, switched.expectedMonthly * 12)
    : checkTds(tax.total, p.tdsThisMonth, Math.max(0, tax.total - regularTax), Math.min(regularTax, tax.total));
  // On the old regime, tax depends on rent, investments and deductions AprilSe can't see, so it never calls the cut wrong.
  const tds = p.regime === "old" ? { ...checked, status: "ok" as const } : checked;
  const cut = rupees(tds.actualMonthly);
  const expected = rupees(tds.expectedMonthly);

  let message: Bilingual;
  switch (tds.status) {
    case "wrongly-cut":
      message = {
        en: `${cut} tax was cut, but on this salary you owe ₹0 this year.`,
        hi: `${cut} टैक्स कटा, जबकि इस सैलरी पर इस साल ₹0 टैक्स बनता है।`,
      };
      break;
    case "too-high":
      message = switched
        ? {
            en: `${cut} tax cut this month; about ${expected} would be enough, counting your old job's pay and tax.`,
            hi: `इस महीने ${cut} टैक्स कटा; पिछली नौकरी की सैलरी और टैक्स जोड़कर लगभग ${expected} काफ़ी होता।`,
          }
        : {
            en: `${cut} tax cut this month; about ${expected} would be enough.`,
            hi: `इस महीने ${cut} टैक्स कटा; लगभग ${expected} काफ़ी होता।`,
          };
      break;
    case "too-low":
      message = {
        en:
          tds.actualMonthly === 0
            ? `No tax was cut this month, but about ${expected} a month is needed, so a bigger cut may come in Feb–Mar.`
            : `Only ${cut} tax cut this month; about ${expected} is needed, so a bigger cut may come in Feb–Mar.`,
        hi:
          tds.actualMonthly === 0
            ? `इस महीने कोई टैक्स नहीं कटा, जबकि हर महीने लगभग ${expected} चाहिए, इसलिए फ़रवरी–मार्च में बड़ी कटौती हो सकती है।`
            : `इस महीने सिर्फ़ ${cut} टैक्स कटा; लगभग ${expected} चाहिए, इसलिए फ़रवरी–मार्च में बड़ी कटौती हो सकती है।`,
      };
      break;
    default:
      message =
        tax.total === 0
          ? {
              en: "Tax looks right: you owe ₹0 this year, and ₹0 was cut.",
              hi: "टैक्स सही है: इस साल आप पर ₹0 टैक्स बनता है, और ₹0 कटा है।",
            }
          : {
              en: `Tax looks right: ${cut} cut this month, in line with ${rupees(tax.total)} for the year.`,
              hi: `टैक्स सही है: इस महीने ${cut} कटा, जो साल के ${rupees(tax.total)} के हिसाब से ठीक है।`,
            };
  }

  // One suggested step, chosen from what this payslip shows.
  let step: PaydaySummary["step"] = null;
  let saving = 0;
  const allowances = annualBills(p);
  if (tds.status === "wrongly-cut") {
    step = {
      title: { en: `${cut} of tax cut that you don't owe`, hi: `${cut} टैक्स कटा, जो बनता ही नहीं` },
      body: {
        en: "See what to tell HR, and how the money comes back.",
        hi: "देखें HR से क्या कहें, और पैसा कैसे वापस मिलेगा।",
      },
      screen: "save",
    };
  } else if (p.raise) {
    const r = raiseImpact(p.annualGross, p.raise.newAnnualGross);
    const nps = npsCheck({ existingEmployerNps: (p.slip.employerNps ?? 0) * 12, grossSalary: p.raise.newAnnualGross, annualBasic: p.raise.newAnnualBasic });
    saving = (nps.zeroTax ?? nps.max).taxSaved;
    step = {
      title: { en: `Your raise from ${p.raise.from}`, hi: `${p.raise.from} से आपकी बढ़ी सैलरी` },
      body: {
        en: `On the new salary, tax would be ${rupees(r.after.total)} a year. See how to bring it down.`,
        hi: `नई सैलरी पर साल का टैक्स ${rupees(r.after.total)} होगा। देखें इसे कैसे कम करें।`,
      },
      screen: "plan",
    };
  } else if (allowances > 0 && tax.total > 0) {
    const withPerks = salaryTax({ grossSalary: p.annualGross, exemptReimbursements: allowances });
    saving = tax.total - withPerks.total;
    const monthly = rupees(allowances / 12);
    step = {
      title: { en: `${monthly} a month of allowance taxed as salary`, hi: `हर महीने ${monthly} का भत्ता सैलरी की तरह टैक्स हो रहा है` },
      body: {
        en: `Move it to SmartPerks and tax drops from ${rupees(tax.total)} to ${rupees(withPerks.total)} a year.`,
        hi: `इसे SmartPerks में ले जाएँ तो साल का टैक्स ${rupees(tax.total)} से ${rupees(withPerks.total)} हो जाएगा।`,
      },
      screen: "save",
    };
  } else if (tax.total > 0) {
    const perks = perksFor(p, p.annualGross);
    // No pay to move into SmartPerks: employer NPS is the way left.
    const nps = perks ? null : npsCheck({ existingEmployerNps: (p.slip.employerNps ?? 0) * 12, grossSalary: p.annualGross, annualBasic: p.annualBasic, employerPf: Math.round(p.annualBasic * 0.12) });
    saving = perks?.taxSaved ?? (nps!.zeroTax ?? nps!.max).taxSaved;
    step = {
      title: { en: `Tax this year: ${rupees(tax.total)}`, hi: `इस साल का टैक्स: ${rupees(tax.total)}` },
      body:
        perks && perks.tax === 0
          ? {
              en: `Moving ${rupees(perks.amount)} a year of pay into SmartPerks or NPS brings it to ₹0.`,
              hi: `साल के ${rupees(perks.amount)} SmartPerks या NPS में डालने से यह ₹0 हो जाता है।`,
            }
          : {
              en: `SmartPerks or NPS can cut it by ${rupees(saving)} a year without changing your total pay.`,
              hi: `कुल सैलरी बदले बिना SmartPerks या NPS से यह साल में ${rupees(saving)} घट सकता है।`,
            },
      screen: "save",
    };
  } else if (p.outsideWork) {
    const cutOutside = rupees(p.outsideWork.tdsCut);
    step = {
      title: { en: `${cutOutside} cut from your outside work`, hi: `बाहर के काम से ${cutOutside} कटे` },
      body: { en: "This money can come back to you. Ask AprilSe how.", hi: "यह पैसा आपको वापस मिल सकता है। AprilSe से पूछें कैसे।" },
      screen: "ask",
    };
  } else if (p.annualGross >= 9_00_000) {
    step = {
      title: { en: "Expecting a raise?", hi: "सैलरी बढ़ने वाली है?" },
      body: {
        en: `Tax starts above ${lakhs(ZERO_TAX_GROSS)}. See what a raise would do before you sign.`,
        hi: `${lakhs(ZERO_TAX_GROSS)} से ऊपर टैक्स शुरू होता है। साइन करने से पहले देखें कि बढ़ोतरी से क्या बदलेगा।`,
      },
      screen: "plan",
    };
  } else {
    step = {
      title: { en: "Questions about your payslip?", hi: "सैलरी स्लिप पर कोई सवाल?" },
      body: {
        en: "Ask AprilSe in your language. It answers from your own payslip.",
        hi: "AprilSe से अपनी भाषा में पूछें। जवाब आपकी अपनी सैलरी स्लिप से मिलेगा।",
      },
      screen: "ask",
    };
  }

  let colour: CheckColour = "green";
  if (tds.status === "wrongly-cut") colour = "red";
  else if (tds.status !== "ok" || (saving > 0 && !p.raise)) colour = "amber";

  if (p.regime === "old") {
    colour = "amber";
    message = {
      en: `Your slip says you chose the old tax regime. AprilSe checks the new regime, where tax on this salary would be ${rupees(
        tax.total,
      )} a year; under the old regime it depends on your rent, investments and deductions.`,
      hi: `आपकी स्लिप के अनुसार आपने पुरानी टैक्स व्यवस्था चुनी है। AprilSe नई व्यवस्था से जाँच करता है, जिसमें इस सैलरी पर साल का टैक्स ${rupees(
        tax.total,
      )} होगा; पुरानी व्यवस्था में यह आपके किराए, निवेश और छूट पर निर्भर करता है।`,
    };
    step = {
      title: { en: "Old or new regime: Which is better for you?", hi: "पुरानी या नई व्यवस्था: आपके लिए कौन बेहतर?" },
      body:
        tax.total === 0
          ? {
              en: "On this salary the new regime gives ₹0 tax. Compare before you choose again for next year; a CA can check your deductions.",
              hi: "इस सैलरी पर नई व्यवस्था में टैक्स ₹0 है। अगले साल चुनने से पहले तुलना करें; CA आपकी छूट जाँच सकता है।",
            }
          : {
              en: "See both side by side: add your rent and savings, and AprilSe works out which costs less.",
              hi: "दोनों साथ-साथ देखें: अपना किराया और बचत जोड़ें, AprilSe बताएगा कि किसमें कम टैक्स है।",
            },
      screen: tax.total === 0 ? "ask" : "regime",
    };
  }

  return {
    gross,
    deductions,
    takeHome: gross - deductions,
    annualTax: tax.total,
    tds,
    colour,
    message,
    step,
  };
}
