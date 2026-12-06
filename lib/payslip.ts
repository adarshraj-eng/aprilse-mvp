// Payslip reader: turns the text of a payslip PDF into pay lines the tax engine can use.
// It works on positioned text (label and amount side by side on a row), so it handles the
// usual Indian layout with earnings and deductions in two columns, or one column.
// It keeps only pay lines and a few details (name, designation, location, month).
// PAN, bank account and other identifiers are never read or kept.

export type TextItem = { str: string; x: number; y: number; fontSize?: number };

export type EarnKey = "basic" | "da" | "hra" | "special" | "fuel" | "phone" | "other";
export type DedKey = "pf" | "esic" | "pt" | "other";
export type SlipLine<K extends string> = { key: K; label: string; amount: number };

export type PayslipRead = {
  month: string | null;
  name: string | null;
  designation: string | null;
  location: string | null;
  /** From the slip if printed, otherwise 12 × this month's gross. */
  annualGross: number;
  annualGrossPrinted: boolean;
  earnings: SlipLine<EarnKey>[];
  deductions: SlipLine<DedKey>[];
  tds: number;
  /** Employer NPS a month, if the slip shows it. */
  employerNps: number;
  grossMonthly: number;
  net: number;
  /** A revised salary mentioned on the slip, such as an appraisal note. */
  raise: { newAnnualGross: number; from: string } | null;
  /** Things the employee should check, in plain words. */
  warnings: string[];
};

export class PayslipError extends Error {}

const MONTHS = "January|February|March|April|May|June|July|August|September|October|November|December";
const MONTH_YEAR = new RegExp(`\\b(${MONTHS})[\\s,'-]+(20\\d\\d)\\b`, "i");
const AMOUNT = /^(?:₹|rs\.?|inr)?\s*(\d{1,3}(?:,\d{2,3})+|\d+)(\.\d{1,2})?(?:\s*(?:cr|dr))?$/i;

/** "₹ 1,00,966.00", "Rs. 5,700", "200" → number; anything else → null. */
export function parseAmount(s: string): number | null {
  const m = s.trim().match(AMOUNT);
  if (!m) return null;
  return Math.round(Number(m[1].replace(/,/g, "") + (m[2] ?? "")));
}

type Cell = { str: string; x: number };

/** "Basic Pay 47,500.00" in one piece → label and amount. Needs money formatting, so "December 2026" stays whole. */
const MERGED = /^(.*[a-z)].*?)\s+((?:₹|rs\.?|inr)?\s*(?:\d{1,3}(?:,\d{2,3})+(?:\.\d{1,2})?|\d+\.\d{1,2}))$/i;

/** Groups text items into rows (top to bottom) of cells (left to right). */
export function toRows(items: TextItem[]): Cell[][] {
  const kept = items
    // Big text is a watermark ("SAMPLE", "CONFIDENTIAL"), not a pay line.
    .filter((i) => i.str.trim() !== "" && (i.fontSize ?? 10) <= 36)
    .sort((a, b) => b.y - a.y || a.x - b.x);
  const rows: { y: number; cells: Cell[] }[] = [];
  for (const i of kept) {
    const str = i.str.trim();
    const m = str.match(MERGED);
    // "Rs. 12,000" is an amount, not a label "Rs." and an amount.
    const cells = m && !/^(₹|rs\.?|inr)$/i.test(m[1].trim()) ? [{ str: m[1].trim(), x: i.x }, { str: m[2].trim(), x: i.x + 0.1 }] : [{ str, x: i.x }];
    const row = rows.find((r) => Math.abs(r.y - i.y) <= 2.5);
    if (row) row.cells.push(...cells);
    else rows.push({ y: i.y, cells });
  }
  return rows.map((r) => r.cells.sort((a, b) => a.x - b.x));
}

type Kind =
  | { type: "earning"; key: EarnKey }
  | { type: "deduction"; key: DedKey }
  | { type: "tds" }
  | { type: "employerNps" }
  | { type: "total"; which: "gross" | "deductions" | "net" }
  | { type: "annual" }
  | { type: "skip" };

/** What a pay line is, from its label. Order matters: "Professional Tax" before "Income Tax". */
export function classify(label: string): Kind | null {
  const l = label.toLowerCase();
  if (/\b(annual|yearly|per annum|p\.a\.)\b.*\b(gross|salary|ctc)\b|\bctc\b/.test(l)) return { type: "annual" };
  if (/employer/.test(l)) return /\bnps\b|national pension/.test(l) ? { type: "employerNps" } : { type: "skip" };
  if (/\bytd\b|year to date|days|leave balance|\bpan\b|\buan\b|account|a\/c|\bifsc\b|\bid\b|code|number|\bno\.?$|date|joining/.test(l))
    return { type: "skip" };
  if (/net (pay|salary|amount)|take.?home|net payable/.test(l)) return { type: "total", which: "net" };
  if (/total deductions?|gross deductions?/.test(l)) return { type: "total", which: "deductions" };
  if (/^(gross|total)\b.*\b(earnings?|salary|pay)\b|^gross$|^total earnings?$/.test(l)) return { type: "total", which: "gross" };
  if (/professional tax|prof\.? ?tax|^p\.? ?t\.?$/.test(l)) return { type: "deduction", key: "pt" };
  if (/income tax|\btds\b|tax deducted|^i\.? ?t\.?$/.test(l)) return { type: "tds" };
  if (/\bvpf\b|voluntary/.test(l)) return { type: "deduction", key: "other" };
  if (/provident|\bepf\b|\bpf\b/.test(l)) return { type: "deduction", key: "pf" };
  if (/\besic?\b|state insurance/.test(l)) return { type: "deduction", key: "esic" };
  if (/labour welfare|\blwf\b|loan|advance|recovery|deduction|\bnps\b|canteen|insurance/.test(l)) return { type: "deduction", key: "other" };
  if (/\bbasic\b/.test(l)) return { type: "earning", key: "basic" };
  if (/dearness|^d\.?a\.?$/.test(l)) return { type: "earning", key: "da" };
  if (/house rent|\bhra\b/.test(l)) return { type: "earning", key: "hra" };
  if (/fuel|petrol|vehicle|car (allowance|maintenance)|conveyance/.test(l)) return { type: "earning", key: "fuel" };
  if (/phone|mobile|telephone|internet|broadband|communication/.test(l)) return { type: "earning", key: "phone" };
  if (/special|flexi|flexible|personal allowance/.test(l)) return { type: "earning", key: "special" };
  if (/allowance|bonus|incentive|overtime|arrears?|\blta\b|leave travel|variable|commission|reimbursement/.test(l))
    return { type: "earning", key: "other" };
  return null;
}

const DETAIL_LABELS: [RegExp, "name" | "designation" | "location"][] = [
  [/^(employee )?name$/i, "name"],
  [/^designation$|^job title$|^role$/i, "designation"],
  [/^(work |base |job )?location$|^city$|^place of posting$/i, "location"],
];

/** Labels found in the details block of a payslip. */
const DETAIL_FIELD =
  /^(employee (name|id|code|no\.?)|name|designation|department|(work |base )?location|date of joining|doj|pan|uan|bank a\/c|bank account( no\.?)?|days paid|paid days|annual gross salary|grade|gender|pf no\.?|esic no\.?)$/i;

/** Reads a payslip from positioned text. Throws PayslipError when it can't find the pay lines. */
export function readPayslip(items: TextItem[]): PayslipRead {
  const rows = toRows(items);
  if (!rows.length)
    throw new PayslipError("This PDF has no readable text. It may be a scan or a photo; try the payslip PDF from your HR portal.");

  const earnings: SlipLine<EarnKey>[] = [];
  const deductions: SlipLine<DedKey>[] = [];
  const totals: Partial<Record<"gross" | "deductions" | "net", number>> = {};
  const details: Partial<Record<"name" | "designation" | "location", string>> = {};
  const skipped: string[] = [];
  let tds: number | null = null;
  let employerNps = 0;
  let annualPrinted: number | null = null;

  for (const cells of rows) {
    cells.forEach((cell, i) => {
      const next = cells[i + 1];
      // Details such as "Employee Name | Riya Sharma": text label followed by a text value.
      // A value that wrapped onto two lines leaves the next label beside it; never take a label as a value.
      for (const [re, key] of DETAIL_LABELS)
        if (re.test(cell.str) && next && parseAmount(next.str) === null && !DETAIL_FIELD.test(next.str) && !details[key])
          details[key] = next.str.slice(0, 60);

      const amount = parseAmount(cell.str);
      const label = cells[i - 1]?.str;
      if (amount === null || !label || parseAmount(label) !== null) return;
      const kind = classify(label);
      if (!kind) {
        skipped.push(label);
        return;
      }
      switch (kind.type) {
        case "earning":
          earnings.push({ key: kind.key, label, amount });
          break;
        case "deduction":
          deductions.push({ key: kind.key, label, amount });
          break;
        case "tds":
          tds = (tds ?? 0) + amount;
          break;
        case "employerNps":
          employerNps += amount;
          break;
        case "total":
          totals[kind.which] ??= amount;
          break;
        case "annual":
          annualPrinted ??= amount;
          break;
      }
    });
  }

  if (!earnings.some((e) => e.key === "basic"))
    throw new PayslipError(
      "We couldn't find the pay lines (basic pay, allowances, deductions) in this PDF. Is it a monthly payslip?",
    );

  const warnings: string[] = [];
  let grossMonthly = earnings.reduce((t, e) => t + e.amount, 0);
  // Lines we didn't recognise still count if the slip's own total says so.
  if (totals.gross !== undefined && totals.gross - grossMonthly > 1) {
    earnings.push({ key: "other", label: "Other earnings", amount: totals.gross - grossMonthly });
    warnings.push(`Some earnings lines weren't recognised; we added ${totals.gross - grossMonthly} as other taxable pay.`);
    grossMonthly = totals.gross;
  }
  const dedSum = deductions.reduce((t, d) => t + d.amount, 0) + (tds ?? 0);
  if (totals.deductions !== undefined && totals.deductions - dedSum > 1) {
    deductions.push({ key: "other", label: "Other deductions", amount: totals.deductions - dedSum });
    warnings.push(`Some deduction lines weren't recognised; we added ${totals.deductions - dedSum} as other deductions.`);
  }
  if (tds === null) warnings.push("No income tax (TDS) line was found, so we took it as ₹0.");
  const net = grossMonthly - deductions.reduce((t, d) => t + d.amount, 0) - (tds ?? 0);
  if (totals.net !== undefined && Math.abs(totals.net - net) > 2)
    warnings.push(`The slip's net pay (${totals.net}) doesn't match its lines (${net}). Check the numbers below.`);
  if (skipped.length) warnings.push(`Not used: ${[...new Set(skipped)].slice(0, 4).join(", ")}.`);

  const fromMonthly = Math.round((grossMonthly * 12) / 100) * 100;
  const annualGross = annualPrinted && annualPrinted >= grossMonthly * 6 ? annualPrinted : fromMonthly;
  if (annualPrinted && Math.abs(annualPrinted - fromMonthly) > fromMonthly * 0.15)
    warnings.push("The annual salary on the slip is quite different from 12 times this month's pay; we used the annual figure.");

  const text = rows.map((r) => r.map((c) => c.str).join(" "));
  const month = text.join("\n").match(MONTH_YEAR);

  return {
    month: month ? `${cap(month[1])} ${month[2]}` : null,
    name: details.name ?? null,
    designation: details.designation ?? null,
    location: details.location ?? null,
    annualGross,
    annualGrossPrinted: annualGross === annualPrinted,
    earnings,
    deductions,
    tds: tds ?? 0,
    employerNps,
    grossMonthly,
    net,
    raise: findRaise(text, annualGross),
    warnings,
  };
}

/** An appraisal or revised-salary note, such as "revised annual gross salary from April 2027 is ₹13,50,000". */
function findRaise(lines: string[], current: number): PayslipRead["raise"] {
  for (let i = 0; i < lines.length; i++) {
    const window = `${lines[i]} ${lines[i + 1] ?? ""}`;
    if (!/revised|appraisal|increment|hike/i.test(window)) continue;
    const amounts = [...window.matchAll(/(?:₹|rs\.?|inr)\s*([\d,]+)/gi)].map((m) => Number(m[1].replace(/,/g, "")));
    const newAnnualGross = Math.max(0, ...amounts);
    const from = window.match(MONTH_YEAR);
    if (newAnnualGross > current && newAnnualGross < current * 3)
      return { newAnnualGross, from: from ? `${cap(from[1])} ${from[2]}` : "your next appraisal" };
  }
  return null;
}

const cap = (s: string) => s[0].toUpperCase() + s.slice(1).toLowerCase();
