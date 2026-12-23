// The person behind a payslip, in the shape every screen uses.
// It is built from the payslip the employee uploads (or a sample), never typed in by hand.
import { deductionKind, earningKind } from "./allowances";
import type { DedKey, EarnKey, PayslipRead } from "./payslip";
import { PERK_MAX } from "./smartperks";

export type Lang = "en" | "hi";

export type PayLine = {
  key: string;
  label: string;
  labelHi: string;
  amount: number; // per month
  explain: string;
  explainHi: string;
  /** Paid this month only (a bonus, arrears; unpaid leave as a minus). */
  oneOff?: boolean;
  /** Paid back against bills, outside taxable salary. */
  taxFree?: boolean;
  /** The full-month amount when this month was short (days not paid). */
  full?: number;
};

export type Persona = {
  /** Stable for the same payslip, so answers can be cached. */
  id: string;
  /** First name, or "" when the slip doesn't show one. */
  name: string;
  role: string;
  month: string;
  annualGross: number;
  annualBasic: number;
  earnings: PayLine[];
  deductions: PayLine[]; // TDS is listed separately as tdsThisMonth
  tdsThisMonth: number;
  /** A revised salary noted on the slip, such as an appraisal. */
  raise?: { newAnnualGross: number; newAnnualBasic: number; from: string };
  /** Fuel and phone allowances paid as taxable salary, which could move to SmartPerks. */
  unclaimedAllowances?: { label: "Fuel" | "Phone"; /** What can move to SmartPerks tax-free. */ monthly: number; /** What the payslip pays, when that is more than the tax rules allow. */ paid?: number }[];
  /** Tax cut on income outside this job. Not on a payslip; kept for a later "other income" question. */
  outsideWork?: { fees: number; tdsCut: number; what: string };
  /** This month's one-off pay (bonus, arrears; unpaid leave as a minus), counted once in the year. */
  oneOff?: number;
  /** The tax regime, when the slip says. AprilSe's numbers are for the new regime. */
  regime?: "old" | "new" | null;
  /** The payslip as read, sent to the server for AI answers. */
  slip: PayslipRead;
};

type Words = { labelHi: string; explain: string; explainHi: string };

const EARNING_WORDS: Record<EarnKey, Words> = {
  basic: {
    labelHi: "मूल वेतन",
    explain: "The core of your salary. PF and NPS limits are worked out on this.",
    explainHi: "सैलरी का मुख्य हिस्सा। PF और NPS की सीमा इसी पर तय होती है।",
  },
  da: {
    labelHi: "महँगाई भत्ता (DA)",
    explain: "Dearness allowance. It counts like basic pay for PF and NPS, and it is taxed.",
    explainHi: "महँगाई भत्ता। PF और NPS के लिए यह मूल वेतन जैसा गिना जाता है, और इस पर टैक्स लगता है।",
  },
  hra: {
    labelHi: "मकान किराया भत्ता (HRA)",
    explain: "Help with rent. In the new tax regime it is taxed like the rest of your pay.",
    explainHi: "किराए के लिए भत्ता। नई टैक्स व्यवस्था में इस पर भी टैक्स लगता है।",
  },
  special: {
    labelHi: "विशेष भत्ता",
    explain: "The flexible part of pay. It can be moved into SmartPerks or NPS to save tax.",
    explainHi: "सैलरी का लचीला हिस्सा। इसे SmartPerks या NPS में बदलकर टैक्स बचा सकते हैं।",
  },
  fuel: {
    labelHi: "ईंधन भत्ता",
    explain: "Paid as salary, so it is taxed. Through SmartPerks, spent by UPI on fuel for work travel, it would not be.",
    explainHi: "सैलरी की तरह मिलता है, इसलिए टैक्स लगता है। SmartPerks से, काम के सफ़र का ईंधन UPI से खरीदें तो नहीं लगेगा।",
  },
  phone: {
    labelHi: "फ़ोन भत्ता",
    explain: "Paid as salary, so it is taxed. Through SmartPerks, paying the phone bill by UPI, it would not be.",
    explainHi: "सैलरी की तरह मिलता है, इसलिए टैक्स लगता है। SmartPerks से फ़ोन बिल UPI से भरें तो नहीं लगेगा।",
  },
  other: {
    labelHi: "अन्य भत्ता",
    explain: "Other pay, such as allowances or a bonus. It is taxed like the rest of your salary.",
    explainHi: "बाकी सैलरी, जैसे भत्ते या बोनस। इस पर बाकी सैलरी की तरह टैक्स लगता है।",
  },
};

/** A line's Hindi name and explanation: from the allowance catalogue when it knows the line, else by its kind. */
const TAX_FREE_WORDS = (label: string): Words => ({
  labelHi: label,
  explain: "Paid back against your bills, outside your salary. It isn't taxed.",
  explainHi: "आपके बिलों के बदले लौटाया गया पैसा, सैलरी से अलग। इस पर टैक्स नहीं लगता।",
});

function earningWords(key: EarnKey, label: string): Words {
  const k = earningKind(label);
  if (k && (key === "other" || k.id === "internet" || k.id === "conveyance")) return { labelHi: k.hi, explain: k.explain, explainHi: k.explainHi };
  return { ...EARNING_WORDS[key], labelHi: key === "other" ? label : EARNING_WORDS[key].labelHi };
}
function deductionWords(key: DedKey, label: string): Words {
  const k = key === "other" ? deductionKind(label) : null;
  if (k) return { labelHi: k.hi, explain: k.explain, explainHi: k.explainHi };
  return { ...DEDUCTION_WORDS[key], labelHi: key === "other" ? label : DEDUCTION_WORDS[key].labelHi };
}

const DEDUCTION_WORDS: Record<DedKey, Words> = {
  pf: {
    labelHi: "भविष्य निधि (PF)",
    explain: "Your savings, not a tax: usually 12% of basic. Your employer adds the same amount.",
    explainHi: "यह आपकी बचत है, टैक्स नहीं: आम तौर पर मूल वेतन का 12%। कंपनी भी इतना ही जोड़ती है।",
  },
  esic: {
    labelHi: "ESIC (कर्मचारी राज्य बीमा)",
    explain: "Health cover for you and your family: 0.75% of pay. It is not a tax.",
    explainHi: "आपके और परिवार के लिए स्वास्थ्य बीमा: सैलरी का 0.75%। यह टैक्स नहीं है।",
  },
  pt: {
    labelHi: "प्रोफेशनल टैक्स",
    explain: "A small state tax on jobs. It is not income tax.",
    explainHi: "नौकरी पर लगने वाला छोटा राज्य टैक्स। यह आयकर नहीं है।",
  },
  other: {
    labelHi: "अन्य कटौती",
    explain: "Another deduction on your payslip, such as a loan repayment or a welfare fund. It is not income tax.",
    explainHi: "सैलरी स्लिप की कोई और कटौती, जैसे लोन की किस्त या वेलफ़ेयर फ़ंड। यह आयकर नहीं है।",
  },
};

const TDS_EXPLAIN = "Income tax your employer cuts each month and pays to the government for you.";
const TDS_EXPLAIN_HI = "आयकर (TDS): हर महीने आपकी सैलरी से कटकर सरकार को जाता है।";
export const TDS_LINE = { label: "Income tax (TDS)", labelHi: "आयकर (TDS)", explain: TDS_EXPLAIN, explainHi: TDS_EXPLAIN_HI };

/** Text from a PDF, made safe to show and to give the AI: no control characters or markup, kept short. */
export function cleanText(s: string, max = 60): string {
  return s.replace(/[\u0000-\u001f\u007f<>{}\[\]`]/g, " ").replace(/\s+/g, " ").trim().slice(0, max);
}

/** Lines with the same key are merged, so each key appears once. */
/**
 * Joins lines of the same kind (two "Basic" rows, say). Different allowances keep their own rows, and so
 * do one-off pay and tax-free reimbursements, which keep their flags.
 */
function merge<K extends string>(lines: { key: K; label: string; amount: number; oneOff?: boolean; taxFree?: boolean; full?: number }[], kindOf: (label: string) => string) {
  const out: { key: K; label: string; amount: number; oneOff?: boolean; taxFree?: boolean; full?: number }[] = [];
  const kinds: string[] = [];
  for (const l of lines) {
    // Lines of no known kind join only when their labels match: a spot award and an RSU perquisite stay apart.
    // Arrears of two allowances, or two different recoveries, stay apart too: "other" lines join only on the same label.
    const known = l.key === "other" ? "" : kindOf(l.label);
    const kind = `${l.key}|${known || l.label.toLowerCase().replace(/[^\p{L}\p{M}]/gu, "")}|${l.oneOff ? 1 : 0}|${l.taxFree ? 1 : 0}`;
    const i = kinds.indexOf(kind);
    const same = i >= 0 ? out[i] : undefined;
    if (same) {
      same.amount += l.amount;
      if (same.full !== undefined || l.full !== undefined) same.full = (same.full ?? 0) + (l.full ?? l.amount);
      same.label = `${same.label} + ${cleanText(l.label, 30)}`;
    } else {
      out.push({
        key: l.key,
        label: cleanText(l.label),
        amount: l.amount,
        ...(l.oneOff ? { oneOff: true } : {}),
        ...(l.taxFree ? { taxFree: true } : {}),
        ...(l.full !== undefined ? { full: l.full } : {}),
      });
      kinds.push(kind);
    }
  }
  return out;
}

function hash(s: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193);
  return (h >>> 0).toString(16).padStart(8, "0");
}

/**
 * A normal month's taxed pay lines: one-off pay (a bonus, arrears) and tax-free reimbursements aside,
 * each at its full-month amount. For anything that projects a month or a year.
 */
export function regularEarnings(p: Pick<Persona, "earnings">): PayLine[] {
  return p.earnings.filter((e) => !e.oneOff && !e.taxFree && e.amount > 0).map((e) => ({ ...e, amount: e.full ?? e.amount }));
}

export function personaFromSlip(slip: PayslipRead): Persona {
  const earnings = merge(slip.earnings, (label) => earningKind(label)?.id ?? "");
  const deductions = merge(slip.deductions, (label) => deductionKind(label)?.id ?? "");
  // A normal month: regular pay at its full-month amount (days not paid, a bonus and reimbursements aside).
  const regularLines = slip.earnings.filter((e) => !e.oneOff && !e.taxFree);
  const regularMonthly = regularLines.reduce((t, e) => t + (e.full ?? e.amount), 0);
  const basicMonthly = regularLines.filter((e) => e.key === "basic" || e.key === "da").reduce((t, e) => t + (e.full ?? e.amount), 0);
  // This month's one-off pay, counted once in the year: a bonus, arrears, a perquisite, and days not paid (a minus).
  const taxed = slip.earnings.filter((e) => !e.taxFree);
  const oneOff = Math.round(taxed.reduce((t, e) => t + (e.oneOff ? e.amount : e.amount - (e.full ?? e.amount)), 0));
  const annualBasic = regularMonthly > 0 ? Math.round((basicMonthly * (slip.annualGross - oneOff)) / regularMonthly) : 0;
  const basicAt = (g: number) => (slip.annualGross ? Math.round((g * annualBasic) / slip.annualGross) : 0);

  const allowances = (["fuel", "phone"] as const)
    // Reimbursements already paid against bills are tax-free; only taxed allowances could move to SmartPerks.
    .map((key) => ({ label: key === "fuel" ? ("Fuel" as const) : ("Phone" as const), monthly: regularLines.filter((e) => e.key === key).reduce((t, e) => t + (e.full ?? e.amount), 0) }))
    .filter((a) => a.monthly > 0)
    .map((a) => (a.label === "Fuel" && a.monthly > PERK_MAX.fuel! ? { ...a, monthly: PERK_MAX.fuel!, paid: a.monthly } : a));

  const role = [slip.designation, slip.location].filter(Boolean).map((s) => cleanText(s!)).join(" · ");
  return {
    id: `slip-${hash(JSON.stringify([earnings, deductions, slip.tds, slip.annualGross, slip.raise, slip.month, slip.regime ?? null, oneOff]))}`,
    name: slip.name ? cleanText(slip.name).split(" ")[0] : "",
    role,
    month: slip.month ? cleanText(slip.month, 20) : "This month",
    annualGross: slip.annualGross,
    annualBasic,
    earnings: earnings.map((e) => ({ ...e, ...(e.taxFree ? TAX_FREE_WORDS(e.label) : earningWords(e.key, e.label)) })),
    deductions: deductions.map((d) => ({ ...d, ...deductionWords(d.key, d.label) })),
    tdsThisMonth: slip.tds,
    raise: slip.raise
      ? { newAnnualGross: slip.raise.newAnnualGross, newAnnualBasic: basicAt(slip.raise.newAnnualGross), from: cleanText(slip.raise.from, 30) }
      : undefined,
    unclaimedAllowances: allowances.length ? allowances : undefined,
    oneOff: oneOff || undefined,
    regime: slip.regime ?? null,
    slip,
  };
}
