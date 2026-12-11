import { earningKind } from "./allowances";
// Payslip reader: turns the text of a payslip PDF into pay lines the tax engine can use.
// It works on positioned text (label and amount side by side on a row), so it handles the
// usual Indian layout with earnings and deductions in two columns, or one column.
// It keeps only pay lines and a few details (name, designation, location, month).
// PAN, bank account and other identifiers are never read or kept.

export type TextItem = { str: string; x: number; y: number; fontSize?: number; width?: number };

export type EarnKey = "basic" | "da" | "hra" | "special" | "fuel" | "phone" | "other";
export type DedKey = "pf" | "esic" | "pt" | "other";
/** oneOff: paid this month only (a bonus, arrears, unpaid leave), so it is counted once in the year, not twelve times. */
export type SlipLine<K extends string> = { key: K; label: string; amount: number; oneOff?: boolean };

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
  /** The tax regime, when the slip says which one the employee chose. */
  regime?: "old" | "new" | null;
  /** Read on the device from the file's text, or by AI from a photo, scan or unusual layout. */
  source?: "device" | "ai";
  /** The uploaded file this payslip came from. */
  file?: string;
  /** Date of joining, "2026-10-01", when the slip prints it: a joining date this tax year means a job switch. */
  joined?: string | null;
};

export class PayslipError extends Error {}

const MONTHS = "January|February|March|April|May|June|July|August|September|October|November|December";
const MONTH_NAMES = MONTHS.split("|");
const MONTH_YEAR = new RegExp(`\\b(${MONTHS})[\\s,'-]+(20\\d\\d)\\b`, "i");
/** "Nov 2025", "Nov-25", "November'25": short or full month name and a 2- or 4-digit year. */
const MON_YEAR =
  /\b(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\.?[\s,'-]+((?:20)?\d\d)\b/i;
/** 01.11.25, 1/11/2025, 01-11-2025 */
const DATE = /\b(\d{1,2})[./-](\d{1,2})[./-](\d{4}|\d{2})\b/;
const AMOUNT = /^(?:₹|rs\.?|inr)?\s*(\d{1,3}(?:,\d{2,3})+|\d+)(\.\d{1,2})?(?:\s*(?:cr|dr))?$/i;

/** "₹ 1,00,966.00", "Rs. 5,700", "200" → number; anything else → null. */
export function parseAmount(s: string): number | null {
  const m = s.trim().match(AMOUNT);
  if (!m) return null;
  return Math.round(Number(m[1].replace(/,/g, "") + (m[2] ?? "")));
}

type Cell = { str: string; x: number; end: number; size: number };

/** "Basic Pay 47,500.00" in one piece → label and amount. Needs money formatting, so "December 2026" stays whole. */
const MERGED = /^(.*[a-z)].*?)\s+((?:₹|rs\.?|inr)?\s*(?:\d{1,3}(?:,\d{2,3})+(?:\.\d{1,2})?|\d+\.\d{1,2}))$/i;
/** "Prof. Tax : 200" in one piece: with a colon, any number is the amount. */
const LABEL_COLON = /^(.*[a-z)ऀ-ॿ].*?)\s*:\s*((?:₹|rs\.?|inr)?\s*\d[\d,]*(?:\.\d{1,2})?)$/i;

/** Groups text items into rows (top to bottom) of cells (left to right). */
export function toRows(items: TextItem[]): Cell[][] {
  const kept = items
    // Big text is a watermark ("SAMPLE", "CONFIDENTIAL"), not a pay line.
    .filter((i) => i.str.trim() !== "" && (i.fontSize ?? 10) <= 36)
    .sort((a, b) => b.y - a.y || a.x - b.x);
  const rows: { y: number; cells: Cell[] }[] = [];
  for (const i of kept) {
    const str = i.str.trim();
    const size = i.fontSize ?? 10;
    // Width from the PDF when known, otherwise a rough estimate from the text length.
    const end = i.x + (i.width ?? str.length * size * 0.5);
    const m = str.match(MERGED) ?? str.match(LABEL_COLON);
    // "Rs. 12,000" is an amount, not a label "Rs." and an amount.
    const cells =
      m && !/^(₹|rs\.?|inr)$/i.test(m[1].trim())
        ? [
            { str: m[1].trim(), x: i.x, end: i.x + m[1].trim().length * size * 0.5, size },
            { str: m[2].trim(), x: i.x + 0.1, end, size },
          ]
        : [{ str, x: i.x, end, size }];
    const row = rows.find((r) => Math.abs(r.y - i.y) <= 2.5);
    if (row) row.cells.push(...cells);
    else rows.push({ y: i.y, cells });
  }
  return rows.map((r) => joinWords(r.cells.sort((a, b) => a.x - b.x)));
}

const DEVANAGARI = /[ऀ-ॿ]/;

/**
 * Many PDFs store each word separately ("Basic", "Salary"). Words of text that sit close together
 * on a row become one label; a wider gap means a new column. Amounts are never joined.
 */
function joinWords(cells: Cell[]): Cell[] {
  const out: Cell[] = [];
  for (const c of cells) {
    const prev = out[out.length - 1];
    const gap = prev ? c.x - prev.end : Infinity;
    // A space between words is about half the font size; a column gap is much wider.
    if (prev && gap <= Math.min(prev.size * 0.75, 8) && parseAmount(prev.str) === null && parseAmount(c.str) === null) {
      // Hindi text often comes in pieces of one word; only a real gap is a space between words.
      const hindi = DEVANAGARI.test(prev.str.slice(-1)) && DEVANAGARI.test(c.str[0]);
      prev.str = hindi && gap < prev.size * 0.2 ? `${prev.str}${c.str}` : `${prev.str} ${c.str}`;
      prev.end = Math.max(prev.end, c.end);
    } else out.push({ ...c });
  }
  return out;
}

type Kind =
  | { type: "earning"; key: EarnKey }
  | { type: "deduction"; key: DedKey }
  | { type: "tds" }
  | { type: "employerNps" }
  | { type: "total"; which: "gross" | "deductions" | "net" }
  | { type: "annual" }
  | { type: "lop" }
  | { type: "skip" };

/** What a pay line is, from its label. Order matters: "Professional Tax" before "Income Tax". */
export function classify(label: string): Kind | null {
  const l = label.toLowerCase();
  // CTC includes the employer's own share (PF, gratuity), so it isn't taxable salary.
  if (/\bctc\b|cost to (the )?company/.test(l)) return { type: "skip" };
  if (/\b(annual|yearly|per annum|p\.a\.)\b.*\b(gross|salary)\b/.test(l)) return { type: "annual" };
  // Employer's share ("Employer PF", "ER Provident Fund", "ER ESI") is not taken from the employee's pay.
  if (/employer|^er\b|\(er\)/.test(l)) return /\bnps\b|national pension/.test(l) ? { type: "employerNps" } : { type: "skip" };
  if (/\bytd\b|year to date|days|leave balance|\bpan\b|\buan\b|account|a\/c|\bifsc\b|\bid\b|code|number|\bno\.?$|date|joining|bank|^paid:?$/.test(l))
    return { type: "skip" };
  if (/net (pay|salary|amount)|take.?home|net payable/.test(l)) return { type: "total", which: "net" };
  // Unpaid leave shown as a deduction lowers this month's salary; it isn't a deduction from pay.
  if (/loss of pay|\blop\b|leave without pay|\blwp\b|unpaid leave|absent/.test(l)) return { type: "lop" };
  if (/total deductions?|gross deductions?|^less:?\s*deductions?$/.test(l)) return { type: "total", which: "deductions" };
  if (/^(gross|total)\b.*\b(earnings?|salary|pay)\b|^gross$|^total gross$|^gross total$|^total earnings?$/.test(l))
    return { type: "total", which: "gross" };
  if (/professional tax|prof\.? ?tax|^p\.? ?t\.?$/.test(l)) return { type: "deduction", key: "pt" };
  if (/income tax|\btds\b|tax deducted|^i\.? ?t\.?$|^less:?\s*(income\s*)?tax$/.test(l)) return { type: "tds" };
  if (/\bvpf\b|voluntary/.test(l)) return { type: "deduction", key: "other" };
  if (/provident|\bepf\b|\bpf\b/.test(l)) return { type: "deduction", key: "pf" };
  if (/\besic?\b|state insurance/.test(l)) return { type: "deduction", key: "esic" };
  if (/labour welfare|\blwf\b|loan|advance|recovery|deduction|\bnps\b|canteen|insurance|mediclaim|premium|\bgmc\b|\bgpa\b|\bgtl\b|donation|charity|\bemi\b/.test(l))
    return { type: "deduction", key: "other" };
  if (/\bbasic\b/.test(l)) return { type: "earning", key: "basic" };
  if (/dearness|^d\.?a\.?$/.test(l)) return { type: "earning", key: "da" };
  if (/house rent|\bhra\b/.test(l)) return { type: "earning", key: "hra" };
  if (/fuel|petrol|vehicle|car (allowance|maintenance)|conveyance/.test(l)) return { type: "earning", key: "fuel" };
  if (/phone|mobile|telephone|internet|broadband|communication/.test(l)) return { type: "earning", key: "phone" };
  if (/special|flexi|flexible|personal allowance/.test(l)) return { type: "earning", key: "special" };
  // Other allowances the catalogue knows (meal coupons, CCA, gym…), even without the word "allowance".
  const kind = earningKind(l);
  if (kind) return { type: "earning", key: kind.perk === "fuel" ? "fuel" : kind.perk === "phone" || kind.perk === "internet" ? "phone" : "other" };
  if (/allowance|bonus|incentive|overtime|arrears?|\blta\b|leave travel|variable|commission|reimbursement/.test(l))
    return { type: "earning", key: "other" };
  return null;
}

/** Pay that comes once, not every month: counted once in the year's salary. */
export const ONE_OFF = /bonus|arrears?|ex.?gratia|encashment|joining|sign.?on|relocation|award|one.?time|variable pay|performance (pay|incentive)|festival/i;

/** "मूल वेतन (Basic Pay)" → "Basic Pay": the English name is the clearest label to show. */
export function tidyLabel(label: string): string {
  const english = label.match(/\(([A-Za-z][^()]*)\)/);
  return DEVANAGARI.test(label) && english ? english[1].trim() : label;
}

/** The tax regime, if the slip says. */
export function findRegime(text: string): "old" | "new" | null {
  if (/\bold\s+(tax\s+)?(regime|scheme)|regime\s*[:\-]?\s*old/i.test(text)) return "old";
  if (/\bnew\s+(tax\s+)?(regime|scheme)|regime\s*[:\-]?\s*new|115\s*bac/i.test(text)) return "new";
  return null;
}

/**
 * The year's salary: the slip's printed annual gross if it has one, otherwise regular pay × 12
 * plus this month's one-off pay once (a bonus counts once; unpaid leave comes off once).
 */
export function yearlyGross(earnings: SlipLine<EarnKey>[], annualPrinted: number | null): { annualGross: number; printed: boolean; warnings: string[] } {
  const gross = earnings.reduce((t, e) => t + e.amount, 0);
  const oneOff = earnings.filter((e) => e.oneOff).reduce((t, e) => t + e.amount, 0);
  const regular = gross - oneOff;
  const fromMonthly = Math.round((regular * 12) / 100) * 100 + oneOff;
  const warnings: string[] = [];
  const bonuses = earnings.filter((e) => e.oneOff && e.amount > 0).map((e) => e.label);
  if (bonuses.length) warnings.push(`One-off pay this month (${bonuses.join(", ")}) is counted once for the year, not every month.`);
  const printed = annualPrinted !== null && annualPrinted >= regular * 6 && annualPrinted <= regular * 24;
  if (printed && Math.abs(annualPrinted! - fromMonthly) > fromMonthly * 0.15)
    warnings.push("The annual salary on the slip is quite different from 12 times this month's pay; we used the annual figure.");
  return { annualGross: printed ? annualPrinted! : fromMonthly, printed, warnings };
}

const DETAIL_LABELS: [RegExp, "name" | "designation" | "location" | "joined"][] = [
  [/^(employee )?name$/i, "name"],
  [/^designation$|^job title$|^role$|^position$/i, "designation"],
  [/^(work |base |job )?location$|^city$|^place of posting$/i, "location"],
  [/^(date of joining|joining date|doj|d\.o\.j\.?|joined on|date joined)$/i, "joined"],
];

const MON3 = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const pad = (n: number) => String(n).padStart(2, "0");

/**
 * A date as written on a payslip → "2019-06-01". Reads "1 Jun 2019", "01-Jun-19", "1st June 2019",
 * "June 1, 2019", "01/06/2019", "01.06.2019" (day first, as in India) and "2019-06-01". Null if it isn't a date.
 */
export function isoDate(s: string): string | null {
  const t = s.trim().toLowerCase().replace(/(\d)(st|nd|rd|th)\b/g, "$1");
  const year = (y: string) => (y.length === 2 ? 2000 + Number(y) : Number(y));
  const ok = (y: number, m: number, d: number) => {
    const date = new Date(Date.UTC(y, m - 1, d));
    return y >= 1950 && y <= 2100 && date.getUTCMonth() === m - 1 && date.getUTCDate() === d ? `${y}-${pad(m)}-${pad(d)}` : null;
  };
  let m: RegExpMatchArray | null;
  if ((m = t.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/))) return ok(Number(m[1]), Number(m[2]), Number(m[3]));
  if ((m = t.match(/^(\d{1,2})[/.\-](\d{1,2})[/.\-](\d{4}|\d{2})$/))) return ok(year(m[3]), Number(m[2]), Number(m[1]));
  if ((m = t.match(/^(\d{1,2})[\s\-.,']*([a-z]{3,9})\.?[\s\-.,']*(\d{4}|\d{2})$/))) {
    const i = MON3.indexOf(m[2].slice(0, 3));
    return i < 0 ? null : ok(year(m[3]), i + 1, Number(m[1]));
  }
  if ((m = t.match(/^([a-z]{3,9})\.?\s+(\d{1,2}),?\s+(\d{4})$/))) {
    const i = MON3.indexOf(m[1].slice(0, 3));
    return i < 0 ? null : ok(Number(m[3]), i + 1, Number(m[2]));
  }
  return null;
}

/** Labels found in the details block of a payslip. */
const DETAIL_FIELD =
  /^(employee (name|id|code|no\.?)|name|designation|position|department|(work |base )?location|date of joining|doj|pan|uan|bank a\/c|bank account( no\.?)?|days paid|paid days|annual gross salary|grade|gender|pf no\.?|esic no\.?)$/i;

/** Reads a payslip from positioned text. Throws PayslipError when it can't find the pay lines. */
export function readPayslip(items: TextItem[]): PayslipRead {
  const rows = toRows(items);
  if (!rows.length)
    throw new PayslipError("This PDF has no readable text. It may be a scan or a photo; try the payslip PDF from your HR portal.");

  const earnings: SlipLine<EarnKey>[] = [];
  const deductions: SlipLine<DedKey>[] = [];
  const totals: Partial<Record<"gross" | "deductions" | "net", number>> = {};
  const details: Partial<Record<"name" | "designation" | "location" | "joined", string>> = {};
  const skipped: string[] = [];
  let tds: number | null = null;
  let employerNps = 0;
  let annualPrinted: number | null = null;
  let lop = 0;
  // Amount columns from the last header row: "Current Month" or "Actual" are this month's pay;
  // "YTD" or "Rate" are not.
  let cols: { x: number; end: number; good: boolean }[] = [];

  for (const cells of rows) {
    if (isHeaderRow(cells)) {
      cols = cells
        .filter((c) => GOOD_COL.test(c.str) || BAD_COL.test(c.str))
        .map((c) => ({ x: c.x, end: c.end, good: !BAD_COL.test(c.str) }));
      continue;
    }
    cells.forEach((cell, i) => {
      // Details: "Employee Name | Riya Sharma", "Employee Name | : | Adarsh", or "Position : Analyst" in one piece.
      // A value that wrapped onto two lines leaves the next label beside it; never take a label as a value.
      const inCell = cell.str.match(/^(.+?)\s*:\s*(.+)$/);
      const labelText = (inCell ? inCell[1] : cell.str).replace(/\s*:$/, "").trim();
      let value = inCell?.[2];
      if (!value) {
        let j = i + 1;
        if (cells[j]?.str === ":") j++;
        value = cells[j]?.str;
      }
      value = value?.replace(/^[:\-–]\s*/, "").trim();
      for (const [re, key] of DETAIL_LABELS)
        if (re.test(labelText) && value && parseAmount(value) === null && !DETAIL_FIELD.test(value) && !details[key])
          details[key] = value.slice(0, 60);

      // A pay line: a text label, then its amount. A small number before the amount ("30" days or units)
      // is a units column, so the last number in the run is the amount.
      // A lone ":" between a label and its amount ("Basic Salary : 14,020") is skipped over.
      if (parseAmount(cell.str) !== null || !/[a-z]/i.test(cell.str)) return;
      const run: number[] = [];
      const runCells: Cell[] = [];
      for (let j = cells[i + 1]?.str === ":" ? i + 2 : i + 1; j < cells.length; j++) {
        const n = parseAmount(cells[j].str);
        if (n === null) break;
        run.push(n);
        runCells.push(cells[j]);
      }
      if (!run.length) return;
      const byColumn = run.length > 1 && cols.length ? pickByColumn(runCells, cols) : -1;
      const amount =
        byColumn >= 0 ? run[byColumn] : run.length > 1 && run.slice(0, -1).every((n) => n <= 366) ? run[run.length - 1] : run[0];
      const label = tidyLabel(cell.str.replace(/\s*:$/, ""));
      const kind = classify(label);
      if (!kind) {
        skipped.push(label);
        return;
      }
      switch (kind.type) {
        case "earning":
          earnings.push({ key: kind.key, label, amount, ...(ONE_OFF.test(label) ? { oneOff: true } : {}) });
          break;
        case "lop":
          lop += amount;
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
  if (lop > 0) {
    earnings.push({ key: "other", label: "Less: unpaid leave (LOP)", amount: -lop, oneOff: true });
    grossMonthly -= lop;
  }
  const dedSum = deductions.reduce((t, d) => t + d.amount, 0) + (tds ?? 0) + lop;
  if (totals.deductions !== undefined && totals.deductions - dedSum > 1) {
    deductions.push({ key: "other", label: "Other deductions", amount: totals.deductions - dedSum });
    warnings.push(`Some deduction lines weren't recognised; we added ${totals.deductions - dedSum} as other deductions.`);
  }
  if (tds === null) warnings.push("No income tax (TDS) line was found, so we took it as ₹0.");
  const net = grossMonthly - deductions.reduce((t, d) => t + d.amount, 0) - (tds ?? 0);
  if (totals.net !== undefined && Math.abs(totals.net - net) > 2)
    warnings.push(`The slip's net pay (${totals.net}) doesn't match its lines (${net}). Check the numbers below.`);
  if (skipped.length) warnings.push(`Not used: ${[...new Set(skipped)].slice(0, 4).join(", ")}.`);

  const year = yearlyGross(earnings, annualPrinted);
  warnings.push(...year.warnings);
  const annualGross = year.annualGross;

  const text = rows.map((r) => r.map((c) => c.str).join(" "));
  const regime = findRegime(text.join(" "));
  if (regime === "old") warnings.push("Your slip says you chose the old tax regime. AprilSe's tax check uses the new regime, so compare both before you decide.");

  return {
    month: findMonth(text),
    name: details.name ?? null,
    designation: details.designation ?? null,
    location: details.location ?? null,
    annualGross,
    annualGrossPrinted: year.printed,
    earnings,
    deductions,
    tds: tds ?? 0,
    employerNps,
    grossMonthly,
    net,
    raise: findRaise(text, annualGross),
    warnings,
    regime,
    joined: details.joined ? isoDate(details.joined) : null,
  };
}

const GOOD_COL = /current|this month|actual|earned|amount|paid/i;
const BAD_COL = /\bytd\b|year to date|cumulative|\brate\b|standard|fixed|full month|entitle/i;
/** A table header: no amounts, a column of names ("Earnings", "Deductions") and at least one amount column name. */
function isHeaderRow(cells: Cell[]): boolean {
  return (
    cells.length >= 2 &&
    cells.every((c) => parseAmount(c.str) === null) &&
    cells.some((c) => /^(earnings?|deductions?|description|particulars|components?|pay head|salary head)s?\b/i.test(c.str)) &&
    cells.some((c) => GOOD_COL.test(c.str) || BAD_COL.test(c.str))
  );
}
/** Of several amounts after a label, the one under a "this month" column; -1 when the columns don't say. */
function pickByColumn(run: Cell[], cols: { x: number; end: number; good: boolean }[]): number {
  const nearest = (c: Cell) =>
    cols.reduce(
      (best, col) => {
        const d = Math.min(Math.abs(c.x - col.x), Math.abs(c.end - col.end));
        return d < best.d ? { d, col } : best;
      },
      { d: Infinity, col: cols[0] },
    ).col;
  return run.findIndex((c) => nearest(c).good);
}

/**
 * The payslip's month. Looks first at lines about the pay month or period, then elsewhere,
 * and never at joining or birth dates. Handles "December 2026", "Nov-25" and "01.11.25-30.11.25".
 */
export function findMonth(lines: string[]): string | null {
  const about = (l: string) => /month|period|pay ?slip|salary slip|pay advice|for the/i.test(l);
  const other = (l: string) => !/joining|\bdoj\b|birth|\bdob\b/i.test(l);
  const named = (l: string) => {
    const full = l.match(MONTH_YEAR);
    if (full) return `${cap(full[1])} ${full[2]}`;
    const short = l.match(MON_YEAR);
    if (!short) return null;
    const m = MONTH_NAMES.find((n) => n.toLowerCase().startsWith(short[1].toLowerCase().slice(0, 3)));
    return m ? `${m} ${short[2].length === 2 ? `20${short[2]}` : short[2]}` : null;
  };
  const dated = (l: string) => {
    const d = l.match(DATE);
    if (!d) return null;
    const m = Number(d[2]);
    const y = d[3].length === 2 ? 2000 + Number(d[3]) : Number(d[3]);
    return m >= 1 && m <= 12 ? `${MONTH_NAMES[m - 1]} ${y}` : null;
  };
  for (const pick of [
    () => lines.filter(about).map(named),
    () => lines.filter(other).map(named),
    () => lines.filter((l) => /period|pay date|month/i.test(l)).map(dated),
  ]) {
    const found = pick().find(Boolean);
    if (found) return found;
  }
  return null;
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

/** "November 2025" → a number that sorts months in order (2025 × 12 + 10); null if not a month. */
export function monthOrder(month: string | null): number | null {
  const m = month?.match(/^([A-Za-z]+) (\d{4})$/);
  if (!m) return null;
  const i = MONTH_NAMES.findIndex((n) => n.toLowerCase() === m[1].toLowerCase());
  return i < 0 ? null : Number(m[2]) * 12 + i;
}

/** The page's text as plain lines, top to bottom, for the AI when the rules can't follow a layout. */
export function itemsToText(items: TextItem[]): string {
  return toRows(items)
    .map((r) => r.map((c) => c.str).join("  "))
    .join("\n");
}

const SLIP_HEADER = /pay ?slip|salary slip|pay advice|salary statement|payslip for|pay stub/i;

/**
 * Several payslips on one page (or in one Word file) are split where a new payslip heading starts.
 * One heading or none: the whole thing is one payslip.
 */
export function splitSlips(items: TextItem[]): TextItem[][] {
  const kept = items.filter((i) => i.str.trim() !== "");
  const ys = [...new Set(kept.filter((i) => SLIP_HEADER.test(i.str)).map((i) => Math.round(i.y)))].sort((a, b) => b - a);
  // Headings on the same line, or within a few lines of each other, are one heading.
  const starts = ys.filter((y, k) => k === 0 || ys[k - 1] - y > 60);
  if (starts.length < 2) return [items];
  return starts.map((top, k) => {
    const below = starts[k + 1] ?? -Infinity;
    return kept.filter((i) => (k === 0 ? true : i.y <= top + 2) && i.y > below + 2);
  });
}
