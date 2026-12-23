import { deductionKind, earningKind } from "./allowances";
import { plainLabel } from "./labels";
// Payslip reader: turns the text of a payslip PDF into pay lines the tax engine can use.
// It works on positioned text (label and amount side by side on a row), so it handles the
// usual Indian layout with earnings and deductions in two columns, or one column.
// It keeps only pay lines and a few details (name, designation, location, month).
// PAN, bank account and other identifiers are never read or kept.

export type TextItem = { str: string; x: number; y: number; fontSize?: number; width?: number };

export type EarnKey = "basic" | "da" | "hra" | "special" | "fuel" | "phone" | "other";
export type DedKey = "pf" | "esic" | "pt" | "other";
/** oneOff: paid this month only (a bonus, arrears, unpaid leave), so it is counted once in the year, not twelve times. */
export type SlipLine<K extends string> = {
  key: K;
  label: string;
  amount: number;
  oneOff?: boolean;
  /** The full-month amount, when this month's pay was cut for days not paid. The year counts this. */
  full?: number;
  /** A reimbursement paid against bills, outside taxable salary. */
  taxFree?: boolean;
};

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
  /** The employer's name, as printed at the top of the slip. */
  employer?: string | null;
  /**
   * Pay and tax from an earlier job this tax year, when the new employer prints it (the Form 12B
   * figures it uses for TDS). Lets the job-switch check work from one payslip.
   */
  previous?: { employer: string | null; gross: number; tds: number; pt: number } | null;
  /** Date of joining, "2026-10-01", when the slip prints it: a joining date this tax year means a job switch. */
  joined?: string | null;
  /** How sure the read is, against the slip's own totals. Doubtful reads get a second look by the AI. */
  check?: SlipCheck;
};

export type SlipCheck = {
  /** An income tax line was found (even if it says zero). */
  taxLine: boolean;
  /** The net pay printed on the slip, when there is one. */
  netPrinted: number | null;
  /** The lines add up to the printed net pay, with nothing left over that wasn't recognised. */
  ok: boolean;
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
/** "12/2026", "12-2026": month and year only. */
const MM_YYYY = /(?<![\d./-])(0?[1-9]|1[0-2])[./-](20\d\d)\b/;
/**
 * An amount as printed: "₹ 1,00,966.00", "Rs. 5,700", "200", "28,500/-", "(1,500.00)" or "-1,500" (negative),
 * "12,000 Cr". Anything else is not an amount.
 */
const AMOUNT = /^(\(|-)?\s*(?:₹|rs\.?|inr)?\s*(-)?\s*(\d{1,3}(?:,\d{2,3})+|\d+)(\.\d{1,2})?\s*(?:\/-)?\s*(\))?(?:\s*(?:cr|dr))?$/i;

/** "₹ 1,00,966.00", "Rs. 5,700", "28,500/-", "200" → number; "(1,500.00)" → -1500; anything else → null. */
export function parseAmount(s: string): number | null {
  const m = s.trim().match(AMOUNT);
  if (!m) return null;
  const open = m[1] === "(";
  if (open !== (m[5] === ")")) return null;
  const n = Math.round(Number(m[3].replace(/,/g, "") + (m[4] ?? "")) * 100) / 100;
  return open || m[1] === "-" || m[2] === "-" ? -n : n;
}

type Cell = { str: string; x: number; end: number; size: number };

const MONEY = String.raw`(?:₹|rs\.?|inr)?\s*(?:\d{1,3}(?:,\d{2,3})+(?:\.\d{1,2})?|\d+\.\d{1,2})(?:\/-)?`;
/** "Basic Pay 47,500.00" in one piece → label and amount. Needs money formatting, so "December 2026" stays whole. */
const MERGED = new RegExp(String.raw`^(.*[a-z)ऀ-ॿ].*?)\s+(${MONEY})$`, "i");
/** "Prof. Tax : 200" in one piece: with a colon, any number is the amount. */
const LABEL_COLON = /^(.*[a-z)ऀ-ॿ].*?)\s*:\s*((?:₹|rs\.?|inr)?\s*\d[\d,]*(?:\.\d{1,2})?(?:\/-)?)$/i;

/** "Net Salary 106100" in one piece: a total's amount, even without commas or paise. */
const TOTAL_PLAIN = /^((?:net|gross|total)\b[a-z ()&/.\-]*?)\s*:?\s+(\d{4,8})$/i;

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
    const m = str.match(MERGED) ?? str.match(LABEL_COLON) ?? str.match(TOTAL_PLAIN);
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
  const words = (r: { y: number; cells: Cell[] }) => ({ y: r.y, cells: joinWords(r.cells.sort((a, b) => a.x - b.x)) });
  return joinStaggered(joinWrapped(fixHindi(rows.map(words)))).map((r) => words(r).cells);
}

/**
 * Hindi in a PDF is stored the way it is drawn: the short "i" sign before its letter ("रािश" for "राशि"), and joined
 * letters missing. Puts the sign back after its letter, restores the word for allowance, and splits "label : amount".
 */
function fixHindi(rows: { y: number; cells: Cell[] }[]): { y: number; cells: Cell[] }[] {
  const cells = rows.flatMap((r) => r.cells).filter((c) => DEVANAGARI.test(c.str));
  if (!cells.length) return rows;
  const drawn = cells.some((c) => /(^|[\s\0\u093e\u0940-\u094c])\u093f/.test(c.str));
  for (const c of cells) {
    if (drawn) c.str = c.str.replace(/\u093f((?:[\u0915-\u0939\u0958-\u095f]\u093c?\u094d)*[\u0915-\u0939\u0958-\u095f]\u093c?)/g, "$1\u093f");
    c.str = c.str
      .replace(/ *\0 */g, "\0")
      .replace(/भ\0+(?=[ाे])/g, "भत्त")
      .replace(/\0+(?=ावसायिक)/g, "व्य")
      .replace(/\0+/g, "")
      .trim();
  }
  for (const r of rows)
    r.cells = r.cells.flatMap((c) => {
      const m = DEVANAGARI.test(c.str) ? c.str.match(LABEL_COLON) : null;
      return m ? [{ ...c, str: m[1].trim(), end: c.x + m[1].length * c.size * 0.4 }, { ...c, str: m[2].trim(), x: c.x + m[1].length * c.size * 0.4 + 1 }] : [c];
    });
  return rows;
}

/** The rest of a label that wrapped: "Allowance", "(Monthly)", "and Periodicals". */
const LABEL_TAIL = /^(allowances?|reimbursements?|benefits?)\b|^[(&\p{Ll}]/u;
const JUST_ALLOWANCE = /^(allowances?|reimbursements?)[.:]?$/i;

/**
 * A long name wraps inside its box ("Pet Care" over "Allowance"), with its amount beside the first line, the last
 * line, or halfway between. The pieces become one label again, on the row that has the amount.
 */
function joinWrapped(rows: { y: number; cells: Cell[] }[]): { y: number; cells: Cell[] }[] {
  const isText = (c: Cell) => parseAmount(c.str) === null && c.str !== ":";
  const beside = (r: { cells: Cell[] }, c: Cell) => r.cells.find((o) => o !== c && o.x >= c.end - 1);
  const alone = (r: { cells: Cell[] }, c: Cell) => { const n = beside(r, c); return !n || isText(n); };
  const under = (r: { cells: Cell[] } | undefined, c: Cell) => r?.cells.find((o) => isText(o) && Math.abs(o.x - c.x) <= 3);
  const drop = (r: { cells: Cell[] }, c: Cell) => { r.cells = r.cells.filter((o) => o !== c); };
  const add = (c: Cell, more: Cell) => { c.str = `${c.str} ${more.str}`; c.end = Math.max(c.end, more.end); };
  // Lines inside one box sit closer than the table's own rows do.
  const paid = rows.filter((r) => r.cells.some((c, i) => i > 0 && !isText(c) && c.str !== ":")).map((r) => r.y);
  const gaps = paid.slice(1).map((y, i) => paid[i] - y).sort((a, b) => a - b);
  const pitch = gaps.length >= 3 ? gaps[Math.floor(gaps.length / 2)] : 0;
  const tight = (c: Cell, gap: number) => gap <= Math.min(c.size * 1.3, pitch * 0.8);
  // Where a name that sat above its amount starts and ends, so its other lines are measured from there.
  const spans = new Map<Cell, { top: number; bottom: number }>();
  const names = (r: { cells: Cell[] }) => [...r.cells].filter((c) => isText(c) && /\p{L}/u.test(c.str) && !sectionOf(c.str));
  // Amount halfway down: nothing under the name on the amount's row, which starts right of the name.
  rows.forEach((row, k) => {
    const next = rows[k + 1];
    for (const c of next ? names(row) : []) {
      if (!alone(row, c) || row.y - next.y > c.size * 0.95) continue;
      const amount = beside(next, c);
      if (!amount || isText(amount) || !next.cells.every((o) => o.x >= c.end - 1 || o.end <= c.x + 1)) continue;
      drop(row, c);
      const last = rows[k + 2];
      const tail = last && next.y - last.y <= c.size * 0.95 ? under(last, c) : undefined;
      spans.set(c, { top: row.y, bottom: tail ? last.y : next.y });
      if (tail && alone(last, tail)) {
        add(c, tail);
        drop(last, tail);
      }
      next.cells = [...next.cells, c].sort((a, b) => a.x - b.x);
    }
  });
  // The lines right above and below a name with an amount, inside the same box.
  rows.forEach((row, k) => {
    for (const c of names(row)) {
      if (alone(row, c)) continue;
      const pieces = (step: 1 | -1) => {
        const out: Cell[] = [];
        const span = spans.get(c);
        let y = span ? (step < 0 ? span.top : span.bottom) : row.y;
        for (let j = k + step; out.length < 3 && rows[j]; j += step) {
          const o = under(rows[j], c);
          // A row this name was already moved out of.
          if (!o && span && rows[j].y <= span.top && rows[j].y >= span.bottom) continue;
          if (!o || !tight(c, Math.abs(y - rows[j].y)) || !alone(rows[j], o) || sectionOf(o.str) || /:$/.test(o.str)) break;
          y = rows[j].y;
          out.push(o);
          drop(rows[j], o);
        }
        return out;
      };
      const above = pieces(-1).reverse();
      const below = pieces(1);
      c.str = [...above, c, ...below].map((p) => p.str).join(" ");
      c.end = Math.max(c.end, ...above.map((p) => p.end), ...below.map((p) => p.end));
    }
  });
  // Tables with no padding: only a leftover "Allowance" (or the like) is safe to join.
  rows.forEach((row, k) => {
    const next = rows[k + 1];
    for (const c of next ? names(row) : []) {
      const below = under(next, c);
      if (!below || row.y - next.y > c.size * 1.6) continue;
      if (alone(row, c)) {
        if (!JUST_ALLOWANCE.test(plainLabel(below.str)) || alone(next, below)) continue;
        below.str = `${c.str} ${below.str}`;
        below.end = Math.max(below.end, c.end);
        drop(row, c);
      } else if (alone(next, below) && LABEL_TAIL.test(plainLabel(below.str)) && !/\ballowance/i.test(plainLabel(c.str))) {
        add(c, below);
        drop(next, below);
      }
    }
  });
  return rows.filter((r) => r.cells.length);
}

/**
 * Some layouts print amounts a few points below their labels, so one line of the table arrives as two rows:
 * names, then numbers. Rows that close, one all text and one all amounts, are one row.
 */
function joinStaggered(rows: { y: number; cells: Cell[] }[]): { y: number; cells: Cell[] }[] {
  const out: { y: number; cells: Cell[] }[] = [];
  const amounts = (r: { cells: Cell[] }) => r.cells.every((c) => parseAmount(c.str) !== null);
  const words = (r: { cells: Cell[] }) => r.cells.every((c) => parseAmount(c.str) === null);
  for (const r of rows) {
    const prev = out[out.length - 1];
    const near = prev && prev.y - r.y <= Math.max(...r.cells.map((c) => c.size)) * 0.8;
    // Every amount must sit to the right of some label, with no label under or over it.
    const clear = near && r.cells.every((a) => prev.cells.every((b) => a.x >= b.end - 1 || a.end <= b.x + 1));
    if (clear && ((words(prev) && amounts(r)) || (amounts(prev) && words(r)))) prev.cells.push(...r.cells);
    else out.push({ y: r.y, cells: [...r.cells] });
  }
  return out;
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

/** "T.D.S." → "tds", "H.R.A." → "hra": dotted initials become one word. */
const undot = (l: string) => l.replace(/^(?:[a-z] ){1,4}[a-z]$/, (m) => m.replace(/ /g, "")).replace(/\b(?:[a-z]\.\s?){2,}(?:[a-z]\b)?/g, (m) => m.replace(/[.\s]/g, "") + " ").replace(/\s+/g, " ").trim();

/** Lines of a tax worksheet, a Form 12B/16 summary or a projection: annual figures, never this month's pay. */
const WORKSHEET_LINE =
  /\bu\/s\b|\bsec(tion)?\.?\s*\d|\b80\s?c|\b80\s?d\b|80\s?ccd|10\s*\(\s*13\s*a|\b24\s*\(?b\)?|chapter\s*vi|standard deduction|exemption|taxable (income|salary)|total income|tax payable|tax on (total )?income|balance tax|tax (deducted|paid|recovered) (so far|till|to date|upto|up to)|\bprojected\b|\bprojection\b|income from (house|other)|house property|previous employer|form\s*1[26]|\brebate\b|relief u\/s|net tax|tax (liability|due)|aggregate/;

/** The state's professional tax, however payroll software shortens it. */
const PT_LINE = /professional\s?tax|\bprof\.? ?tax|^p\.? ?t\.?$|profession tax|^p\.?\s?-?\/?\s?tax\b|\bptax\b|employment tax|^pt (deduction|amount|recovery)|\bprofessional tx\b/;
/**
 * Income tax, in the many ways payslips name it: "TDS", "I.Tax", "Inc. Tax", "IT", "Tax Deduction at Source",
 * "Withholding Tax", "Salary Tax", or just "Tax". Professional tax and worksheet lines are ruled out first.
 */
const TAX_LINE =
  /income.?\s?tax|\binc\.?\s?tax|^i\.?\s?-?tax\b|\bi\.tax|\bt\.?d\.?s\b|\bitds\b|^i\s?\/?\s?t(\s(deduction|recovery|amount|ded\.?))?$|withholding|tax\s?(deducted|deduction|recovered|recovery|withheld|ded\.?)\b|\b(salary|employee|monthly|direct|regular|current) tax\b|\btax on (salary|pay|income)\b|^(less:?\s*)?tax(es)?(\s*(amount|amt|for (the )?month|this month))?$|\bcess\b|surcharge/;
/** A tax line on its own terms: used inside the deductions column, where "Tax Payable" or "Net Tax" is this month's cut. */
const DEDUCTED_TAX = /\b(tax|tds)\b/;

/** What a pay line is, from its label. Order matters: "Professional Tax" before "Income Tax". */
export function classify(label: string): Kind | null {
  const l = undot(plainLabel(label).toLowerCase())
    // "TDS u/s 192" (section 392 in the 2025 Act) is this month's tax on salary, not a worksheet line.
    .replace(/[\s(\-–:]*(?:u\/s|under sec(?:tion)?\.?|sec(?:tion)?\.?)\s*(?:192|392)\b\s*(?:\(1\))?\)?/g, " ")
    .trim();
  // CTC includes the employer's own share (PF, gratuity), so it isn't taxable salary.
  if (/\bctc\b|cost to (the )?company/.test(l)) return { type: "skip" };
  if (/\b(annual|yearly|per annum|p\.a\.)\b.*\b(gross|salary)\b/.test(l) && !/projection|projected|basic/.test(l)) return { type: "annual" };
  // Employer NPS: "Employer NPS", "NPS Govt. Contribution (14%)", "ER NPS", "NPS u/s 80CCD(2)".
  if (
    /\bnps\b|national pension/.test(l) &&
    /employer|\bgovt\b|government|company|management|mgmt|^er\b|\ber\b|\(er\)|80\s?ccd\s*\(?2/.test(l) &&
    !/^less\b|annual|projected|ytd|till|to date|total/.test(l)
  )
    return { type: "employerNps" };
  if (WORKSHEET_LINE.test(l) || /\((annual|yearly|p\.?a\.?)\)|per annum|annual (projection|total|amount|figure)/.test(l)) return { type: "skip" };
  // Employer's share ("Employer PF", "ER Provident Fund", "ER ESI") is not taken from the employee's pay.
  if (/employer|^er\b|\(er\)|gratuity provision|provision for/.test(l)) return { type: "skip" };
  // Anything called an allowance is pay, whatever else its name says ("ID Card Allowance", "Insurance Allowance").
  const allowance = /\ballowances?\b|\bsubsidy\b/.test(l) && !/recover|deduct|refund|exempt|^less\b|^total|^gross|sub.?total|^net\b|\bytd\b|year to date|\bdays?\b/.test(l);
  if (!allowance && /\bytd\b|year to date|\b(?:working|work)?days\b|leave balance|\bpan\b|\buan\b|\bpran\b|account|a\/c|\bifsc\b|\bid\b|\bcode\b|\bnumber\b|\bno\.?$|\bdate\b|joining date|date of joining|bank|^paid:?$|\bhrs?\b.*\brate\b/.test(l))
    return { type: "skip" };
  if (/\bnet (pay|salary|sal|amount|amt|wages|transfer|credit|paid)|take.?home|net payable|amount payable|\bin.?hand\b|amount credited|credited to (your )?bank|salary credited/.test(l)) return { type: "total", which: "net" };
  // Unpaid leave shown as a deduction lowers this month's salary; it isn't a deduction from pay.
  if (!allowance && /loss of pay|\blop\b|leave without pay|\blwp\b|unpaid leave|absent/.test(l)) return { type: "lop" };
  if (/total deductions?|gross deductions?|^less:?\s*deductions?$|deductions? total/.test(l)) return { type: "total", which: "deductions" };
  if (/^(gross|total)\b.*\b(earnings?|salary|pay|emoluments)\b|^gross$|^total gross$|^gross total$|^total earnings?$|^gross (amount|earned)$/.test(l))
    return { type: "total", which: "gross" };
  // Any other total ("Total Reimbursements") is a subtotal, not a pay line.
  if (/^(sub.?)?total\b|^grand total/.test(l)) return { type: "skip" };
  if (PT_LINE.test(l)) return { type: "deduction", key: "pt" };
  if (TAX_LINE.test(l)) return { type: "tds" };
  // Perquisites (RSUs, ESOPs, company car, a cheap loan) are taxable salary; their recovery is a deduction.
  if (/perquisite|\bperqs?\b|17\s*\(2\)|\besops?\b|\brsus?\b|stock (option|award|unit)|sweat equity/.test(l))
    return /recover|deduct|adjust|offset|^less\b/.test(l) ? { type: "deduction", key: "other" } : { type: "earning", key: "other" };
  if (/\bvpf\b|voluntary/.test(l)) return { type: "deduction", key: "other" };
  if (/provident|\bepf\b|\bpf\b|\bgpf\b/.test(l)) return { type: "deduction", key: "pf" };
  if (/\besic?\b|state insurance/.test(l)) return { type: "deduction", key: "esic" };
  if (
    !allowance &&
    /labour welfare|\blwf\b|loan|advance|recovery|deduction|\bnps\b|canteen|insurance|mediclaim|premium|\bgmc\b|\bgpa\b|\bgtl\b|donation|charity|late (coming|mark|arrival)|\bemi\b|\bcghs\b|\bcgegis\b|\bgis\b|licen[cs]e fee|water charges|electricity|\bhba\b|house building|society|union|subscription|\bfine\b|penalty|cafeteria|club/.test(
      l,
    )
  )
    return { type: "deduction", key: "other" };
  if (/\bda on\b|\bda arrears?\b/.test(l)) return { type: "earning", key: "other" };
  if (/\bbasic\b|mool vetan/.test(l)) return { type: "earning", key: "basic" };
  if (/dearness|^da$|\bvda\b|variable da/.test(l)) return { type: "earning", key: "da" };
  if (/house rent|\bhra\b/.test(l)) return { type: "earning", key: "hra" };
  if (/fuel|petrol|vehicle|car (allowance|maintenance)|conveyance/.test(l)) return { type: "earning", key: "fuel" };
  if (/phone|mobile|telephone|internet|broadband|communication/.test(l)) return { type: "earning", key: "phone" };
  if (/special|flexi|flexible|personal (allowance|pay)|\bfbp\b|choice pay/.test(l)) return { type: "earning", key: "special" };
  if (/\blta\b|leave travel/.test(l)) return { type: "earning", key: "other" };
  // Other allowances the catalogue knows (meal coupons, CCA, gym…), even without the word "allowance".
  const kind = earningKind(l);
  if (kind) return { type: "earning", key: kind.perk === "fuel" ? "fuel" : kind.perk === "phone" || kind.perk === "internet" ? "phone" : "other" };
  if (
    /allowance|subsidy|per diem|differential pay|top.?up pay|bonus|incentive|overtime|arrears?|\blta\b|leave travel|variable|commission|reimbursement|award|reward|buyout|encashment|retention|stipend|honorarium|ex.?gratia|gratuity|notice (period )?pay|joining|relocation|referral|shift|\bwages?\b|salary|\bother (earnings?|pay)\b|\ballow\b|\bspl\.? ?all\b|\battire\b|\bbase pay\b|\bfixed pay\b|consolidated pay|\bproject pay\b/.test(
      l,
    )
  )
    return { type: "earning", key: "other" };
  return null;
}

/**
 * Pay that comes once, not every month: counted once in the year's salary. A monthly statutory or
 * attendance bonus is regular pay.
 */
export const ONE_OFF =
  /(?<!statutory |attendance |production |monthly )bonus|arrears?|ex.?gratia|encashment|joining|sign.?on|relocation|award|reward|one.?time|variable pay|performance (pay|incentive)|festival|retention|buyout|notice (period )?pay|\besops?\b|\brsus?\b|stock (option|award|unit)|sweat equity|referral|gratuity/i;

/** Variable pay that isn't scaled up for days not worked: it depends on hours or results, not days. */
const VARIABLE = /overtime|\bot\b|shift|night|incentive|commission|variable|on.?call|\bhrs\b|\bhours?\b/i;

/** "मूल वेतन (Basic Pay)" or "कुल आय / Gross Earnings" → the English name, the clearest label to show. */
export function tidyLabel(label: string): string {
  if (!DEVANAGARI.test(label)) return label;
  const english = label.match(/\(([A-Za-z][^()]*)\)/);
  if (english) return english[1].trim();
  const side = label.split(/\s+\/\s+|\s*\/\s*(?=[A-Za-z])/).find((p) => /[A-Za-z]{2}/.test(p) && !DEVANAGARI.test(p));
  return side ? side.trim() : label;
}

/** The tax regime, if the slip says. */
export function findRegime(text: string): "old" | "new" | null {
  if (/\bold\s+(tax\s+)?(regime|scheme)|(regime|scheme)\s*(opted|chosen|selected)?\s*[:\-]?\s*old\b/i.test(text)) return "old";
  if (/\bnew\s+(tax\s+)?(regime|scheme)|(regime|scheme)\s*(opted|chosen|selected)?\s*[:\-]?\s*new\b|115\s*bac/i.test(text)) return "new";
  return null;
}

/**
 * The year's salary: the slip's printed annual gross if it has one, otherwise full-month regular pay
 * × 12 plus this month's one-offs once (a bonus counts once; days of unpaid leave come off once).
 * Tax-free reimbursements are not salary.
 */
export function yearlyGross(earnings: SlipLine<EarnKey>[], annualPrinted: number | null): { annualGross: number; printed: boolean; warnings: string[] } {
  const taxed = earnings.filter((e) => !e.taxFree);
  const regularLines = taxed.filter((e) => !e.oneOff);
  const regular = regularLines.reduce((t, e) => t + (e.full ?? e.amount), 0);
  const shortfall = regularLines.reduce((t, e) => t + e.amount - (e.full ?? e.amount), 0);
  const oneOff = taxed.filter((e) => e.oneOff).reduce((t, e) => t + e.amount, 0) + shortfall;
  const fromMonthly = Math.round((regular * 12) / 100) * 100 + Math.round(oneOff);
  const warnings: string[] = [];
  const bonuses = taxed.filter((e) => e.oneOff && e.amount > 0).map((e) => e.label);
  if (bonuses.length) warnings.push(`One-off pay this month (${bonuses.slice(0, 4).join(", ")}) is counted once for the year, not every month.`);
  if (shortfall < -1)
    warnings.push(`This month's pay is ₹${Math.round(-shortfall).toLocaleString("en-IN")} less than a full month (days not paid). The year counts full pay in the other months.`);
  const printed = annualPrinted !== null && annualPrinted >= regular * 6 && annualPrinted <= regular * 24;
  if (printed && Math.abs(annualPrinted! - fromMonthly) > fromMonthly * 0.15)
    warnings.push("The annual salary on the slip is quite different from 12 times this month's pay; we used the annual figure.");
  return { annualGross: printed ? annualPrinted! : Math.max(0, fromMonthly), printed, warnings };
}

const DETAIL_LABELS: [RegExp, "name" | "designation" | "location" | "joined" | "employer"][] = [
  [/^(employee'?s? )?name( of (the )?employee)?$|^emp\.? name$/i, "name"],
  [/^designation$|^job title$|^role$|^position$|^post$/i, "designation"],
  [/^(work |base |job )?location$|^city$|^place of posting$|^station$|^branch$/i, "location"],
  [/^(date of joining|joining date|doj|d\.o\.j\.?|joined on|date joined)$/i, "joined"],
  [/^(company|employer|organi[sz]ation|establishment|firm)( name)?$|^name of (the )?(company|employer|establishment)$/i, "employer"],
];
const DAYS_LABELS: [RegExp, "paid" | "month" | "lop"][] = [
  [/^(paid days|days paid|payable days|days payable|no\.? of paid days|paid days in month)$/i, "paid"],
  [/^(days in (the )?month|total days|month days|calendar days|no\.? of days)$/i, "month"],
  [/^(lop days|loss of pay days|lwp days|unpaid (leave )?days|absent days)$/i, "lop"],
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
  /^(employee (name|id|code|no\.?)|name|designation|position|department|(work |base )?location|date of joining|doj|pan|uan|bank a\/c|bank account( no\.?)?|days paid|paid days|annual gross salary|grade|gender|pf no\.?|esic no\.?|emp\.? (no|code|id)\.?|department|station|branch|level|pay level)$/i;

/** "Dr. MEENAKSHI SUNDARAM" → "Meenakshi Sundaram": no title, and capitals turned into a name. */
export function tidyName(s: string): string {
  let n = s.replace(/\s+/g, " ").trim();
  for (let i = 0; i < 2; i++) n = n.replace(/^(mr|mrs|ms|miss|dr|shri|shree|smt|sri|kum|kumari|prof|er|ca|capt|col|adv|sh)\.?\s+/i, "");
  if (/[A-Z]{2}/.test(n) && !/[a-z]/.test(n)) n = n.toLowerCase().replace(/(^|[\s.'-])([a-z])/g, (_, a: string, b: string) => a + b.toUpperCase());
  return n;
}

/** A company's name ends like one, or reads like a government office. */
const COMPANY =
  /\b(pvt|private|ltd|limited|llp|inc|incorporated|corporation|corp|company|co|industries|technologies|technology|solutions|services|systems|enterprises|associates|& sons|chartered accountants|bank|university|college|school|hospital|hospitals|labs?|software|infotech|consultancy|consulting|exports?|imports?|textiles|mills|motors|pharma|pharmaceuticals|foods|group|trust|society|foundation|council|ministry|department of|office of|municipal|corporation|authority|board)\b\.?/i;

/** The employer's name: printed with a label ("Company: …"), or the company line at the top of the slip. */
function findEmployer(rows: Cell[][], labelled: string | undefined): string | null {
  if (labelled) return labelled;
  let best: { s: string; score: number } | null = null;
  const top = rows.slice(0, 6);
  const biggest = Math.max(...top.flat().map((c) => c.size));
  top.forEach((cells, r) => {
    for (const c of cells) {
      const s = tidyLabel(c.str).replace(/\s+/g, " ").trim();
      if (s.length < 3 || s.length > 90 || !/[a-z]{3}/i.test(s) || parseAmount(s) !== null) continue;
      if (SLIP_HEADER.test(s) || /sample|confidential|demo|\bmonth\b|period|employee|\b\d{5,6}\b|:|^(earnings|deductions)$/i.test(s)) continue;
      const score = (COMPANY.test(s) ? 3 : 0) + (c.size >= biggest - 0.5 ? 2 : 0) + (r === 0 ? 1 : 0);
      if (score >= 3 && (!best || score > best.score)) best = { s, score };
    }
  });
  return best ? (best as { s: string }).s.replace(/[,·|-]+$/, "").trim() : null;
}

/** A heading that starts a block of annual or other non-pay figures: a tax worksheet, Form 12B, leave. */
const WORKSHEET_HEADING =
  /(income\s*)?tax\s*(computation|worksheet|calculation|projection|working|details|statement|summary)|computation of (income )?tax|form\s*1[26]\s*b?|previous employer|leave (balance|details|summary|status)|chapter\s*vi|investment (declaration|details|proofs?)|perquisite (details|statement)|annual (projection|summary)|ytd summary|loan (details|summary|balance)|attendance (details|summary)|\bexemptions?\b|deductions? u\/s/i;

/** "none": the employer's own contributions, which never touch the employee's pay. */
type Section = "earn" | "ded" | "reimb" | "none" | "any";
const sectionOf = (s: string): Section | null => {
  const t = plainLabel(tidyLabel(s)).toLowerCase();
  if (/employer/.test(t) && /contribution/.test(t)) return "none";
  if (/\bdeductions?\b|recover(y|ies)|\bcontributions?\b|^(statutory )?taxes\b/.test(t)) return "ded";
  if (/reimburs/.test(t)) return "reimb";
  if (/\bearnings?\b|\ballowances\b|\bemoluments\b|\bincome\b/.test(t)) return "earn";
  if (/^(description|particulars|components?|pay ?heads?|salary heads?|heads?|items?)\b/.test(t)) return "any";
  return null;
};
type ColKind = "actual" | "rate" | "arrears" | "ytd" | "total";
const colOf = (raw: string): ColKind | null => {
  const s = DEVANAGARI.test(raw) ? plainLabel(raw) : raw;
  if (/arrear/i.test(s)) return "arrears";
  if (/\bytd\b|year to date|cumulative|up ?to|till date|progressive|to date/i.test(s)) return "ytd";
  if (/\brate\b|standard|fixed|full month|entitle|master|monthly ctc|gross rate/i.test(s)) return "rate";
  if (/^total( amount)?$|^net amount$/i.test(s.trim())) return "total";
  if (/current|this month|actual|earned|amount|paid|payable|\(₹\)|\(rs\.?\)|value/i.test(s)) return "actual";
  return null;
};
type Col = { x: number; end: number; kind: ColKind; side?: Section };
type Header = { sections: { x: number; kind: Section }[]; cols: Col[] };

/** A table header: no amounts, a column of names ("Earnings", "Deductions") and amount columns. */
function headerOf(cells: Cell[]): Header | null {
  if (cells.length < 2 || cells.some((c) => parseAmount(c.str) !== null)) return null;
  const sections: Header["sections"] = [];
  const cols: Col[] = [];
  cells.forEach((c, i) => {
    const sec = sectionOf(c.str);
    const next = cells[i + 1];
    const nextIsCol = next ? colOf(next.str) !== null && sectionOf(next.str) === null : false;
    if (sec && (nextIsCol || i === 0)) sections.push({ x: c.x, kind: sec });
    else if (sec && (sec === "earn" || sec === "ded") && i > 0) cols.push({ x: c.x, end: c.end, kind: "actual", side: sec });
    else {
      const k = colOf(c.str);
      if (k) cols.push({ x: c.x, end: c.end, kind: k });
    }
  });
  const named = cells.filter((c) => sectionOf(c.str)).length;
  return sections.length && (cols.length || named >= 2) ? { sections, cols } : null;
}

/** The section a label sits in: the last section heading to its left. */
function sideOf(h: Header | null, x: number): Section {
  if (!h) return "any";
  let side: Section = "any";
  for (const s of h.sections) if (s.x <= x + 3) side = s.kind;
  return side;
}

/** Which column each amount after a label sits under. */
function columnsOf(run: Cell[], cols: Col[]): (Col | null)[] {
  return run.map((c) => {
    let best: { d: number; col: Col | null } = { d: 45, col: null };
    for (const col of cols) {
      const d = Math.min(Math.abs(c.x - col.x), Math.abs(c.end - col.end));
      if (d < best.d) best = { d, col };
    }
    return best.col;
  });
}

/** This month's taxable pay: everything paid except tax-free reimbursements. */
export function taxableMonthly(slip: Pick<PayslipRead, "earnings">): number {
  return slip.earnings.filter((e) => !e.taxFree).reduce((t, e) => t + e.amount, 0);
}

/** A normal month's pay: regular pay at its full-month amount, without one-offs or reimbursements. */
export function regularMonthly(slip: Pick<PayslipRead, "earnings">): number {
  return slip.earnings.filter((e) => !e.taxFree && !e.oneOff).reduce((t, e) => t + (e.full ?? e.amount), 0);
}

/** The one smallest set of amounts that adds up to `total` (to the rupee). Null when none does, or when two different sets do. */
export function sumTo(amounts: number[], total: number): number[] | null {
  const n = Math.min(amounts.length, 12);
  let best: number[] | null = null;
  let tie = false;
  for (let mask = 1; mask < 1 << n; mask++) {
    const pick: number[] = [];
    let sum = 0;
    for (let i = 0; i < n; i++) if (mask & (1 << i)) { pick.push(i); sum += amounts[i]; }
    if (Math.abs(sum - total) > 1 || (best && pick.length > best.length)) continue;
    tie = best !== null && pick.length === best.length;
    best = pick;
  }
  return tie ? null : best;
}

/** Reads a payslip from positioned text. Throws PayslipError when it can't find the pay lines. */
export function readPayslip(items: TextItem[]): PayslipRead {
  const rows = toRows(items);
  if (!rows.length)
    throw new PayslipError("This PDF has no readable text. It may be a scan or a photo; try the payslip PDF from your HR portal.");

  const earnings: SlipLine<EarnKey>[] = [];
  const deductions: SlipLine<DedKey>[] = [];
  const totals: Partial<Record<"gross" | "deductions" | "net", number>> = {};
  const details: Partial<Record<"name" | "designation" | "location" | "joined" | "employer", string>> = {};
  const days: Partial<Record<"paid" | "month" | "lop", number>> = {};
  const skipped: string[] = [];
  // Lines with an amount that no rule knows, and where they came among the earnings.
  /** Deductions named only by their words, with no table heading to say so. */
  const untitled = new Set<SlipLine<DedKey>>();
  const unknown: { label: string; amount: number; full?: number; at: number }[] = [];
  const npsLines: number[] = [];
  const prev: { employer: string | null; gross: number; tds: number; pt: number } = { employer: null, gross: 0, tds: 0, pt: 0 };
  let tds: number | null = null;
  let annualPrinted: number | null = null;
  let lop = 0;
  let header: Header | null = null;
  // Inside a tax worksheet, Form 12B block or leave table, rows are annual or other figures, not pay.
  let worksheet = false;
  // A deduction whose name we don't know, on a salary that should have tax, may be the tax itself.
  let unknownDed = false;

  rows.forEach((cells, r) => {
    const h = headerOf(cells);
    if (h) {
      header = h;
      worksheet = false;
      return;
    }
    const rowText = cells.map((c) => c.str).join(" ");
    // A heading on its own ("Employer contributions (not deducted from pay)") ends the table above it.
    if (cells.length === 1 && parseAmount(cells[0].str) === null && cells[0].str.trim().split(/\s+/).length >= 2 && !/:/.test(cells[0].str)) header = null;
    // A heading stands alone on its row ("Income Tax Computation"); "Previous Employer | Kaveri Infotech" is a detail.
    if (cells.length === 1 && parseAmount(cells[0].str) === null && WORKSHEET_HEADING.test(rowText) && !/net pay|net salary/i.test(rowText)) {
      worksheet = true;
      return;
    }
    cells.forEach((cell, i) => {
      // Details: "Employee Name | Riya Sharma", "Employee Name | : | Adarsh", or "Position : Analyst" in one piece.
      // A value that wrapped onto two lines leaves the next label beside it; never take a label as a value.
      const inCell = cell.str.match(/^(.+?)\s*:\s*(.+)$/);
      const labelText = tidyLabel((inCell ? inCell[1] : cell.str).replace(/\s*:$/, "").trim());
      let value = inCell?.[2];
      let valueCell: Cell | undefined;
      if (!value) {
        let j = i + 1;
        if (cells[j]?.str === ":") j++;
        valueCell = cells[j];
        value = valueCell?.str;
      }
      value = value?.replace(/^[:\-–]\s*/, "").trim();
      for (const [re, key] of DETAIL_LABELS)
        if (re.test(labelText) && value && parseAmount(value) === null && !DETAIL_FIELD.test(value) && !details[key]) {
          let v = value;
          // A name or title too long for its box wraps onto the next lines, under the first part.
          if (valueCell && (key === "name" || key === "designation" || key === "employer"))
            for (const next of rows.slice(r + 1, r + 3)) {
              const more = next.find((c) => Math.abs(c.x - valueCell!.x) <= 3);
              const labelBelow = next.some((c) => Math.abs(c.x - cell.x) <= 3);
              if (!more || labelBelow || parseAmount(more.str) !== null || !/^[A-Za-z][A-Za-z .,'&()-]*$/.test(more.str)) break;
              v = `${v} ${more.str}`;
            }
          details[key] = v.slice(0, 80);
        }
      for (const [re, key] of DAYS_LABELS) {
        const n = value ? parseAmount(value) : null;
        if (re.test(labelText) && n !== null && n >= 0 && n <= 31 && days[key] === undefined) days[key] = n;
      }

      // Pay and tax from the previous employer this year (Form 12B), wherever the slip prints them.
      const pl = labelText.toLowerCase();
      if (/previous|prev\.|earlier|former|other employer|form\s*12\s*b/.test(pl) && /employer|company|job|12\s*b/.test(pl)) {
        const n = value ? parseAmount(value) : null;
        if (n === null) {
          if (value && /^(previous|prev\.?|former|earlier) (employer|company)( name)?$|^name of (the )?previous employer$/i.test(labelText) && !DETAIL_FIELD.test(value))
            prev.employer ??= value.slice(0, 80);
        } else if (n > 0) {
          if (/professional tax|\bpt\b/.test(pl)) prev.pt ||= n;
          else if (/\btds\b|tax|cess/.test(pl)) prev.tds ||= n;
          else if (/salary|income|gross|earnings|wages|pay\b/.test(pl)) prev.gross ||= n;
        }
      }

      // A pay line: a text label, then its amount. A small number before the amount ("30" days or units)
      // is a units column, so the last number in the run is the amount.
      // A lone ":" between a label and its amount ("Basic Salary : 14,020") is skipped over.
      if (worksheet || parseAmount(cell.str) !== null || !/\p{L}/u.test(cell.str)) return;
      const runCells: Cell[] = [];
      for (let j = cells[i + 1]?.str === ":" ? i + 2 : i + 1; j < cells.length; j++) {
        if (parseAmount(cells[j].str) === null) break;
        runCells.push(cells[j]);
      }
      if (!runCells.length) {
        // "Net Pay" with its amount on the line below.
        if (totals.net === undefined && classify(tidyLabel(cell.str.replace(/\s*:$/, "")))?.type === "total" && /net|hand|home/i.test(cell.str)) {
          const below = rows[r + 1]?.find((c) => Math.abs(c.x - cell.x) <= 60 && parseAmount(c.str) !== null);
          if (below && (rows[r + 1].length === 1 || Math.abs(below.x - cell.x) <= 3)) totals.net = parseAmount(below.str)!;
        }
        // "Income Tax  -" or "TDS  Nil": the slip says no tax was cut.
        const next = cells[cells[i + 1]?.str === ":" ? i + 2 : i + 1]?.str ?? "";
        if (/^(-+|–|—|nil|n\/?a|zero)$/i.test(next.trim()) && classify(tidyLabel(cell.str.replace(/\s*:$/, "")))?.type === "tds") tds ??= 0;
        return;
      }
      const run = runCells.map((c) => parseAmount(c.str)!);
      const hdr = header as Header | null;
      const cols = hdr?.cols.length ? columnsOf(runCells, hdr.cols) : runCells.map(() => null);
      let amount: number;
      let arrears = 0;
      let full: number | undefined;
      let colSide: Section | undefined;
      if (run.length === 1) {
        // One amount: this month's, unless it sits under an arrears column.
        amount = cols[0]?.kind === "arrears" ? 0 : run[0];
        if (cols[0]?.kind === "arrears") arrears = run[0];
        colSide = cols[0]?.side;
      } else if (cols.some((c) => c && (c.kind === "actual" || c.kind === "total"))) {
        const total = run.find((_, k) => cols[k]?.kind === "total");
        const k = cols.findIndex((c) => c?.kind === "actual");
        amount = total ?? (k >= 0 ? run[k] : 0);
        if (total === undefined) arrears = run.filter((_, k) => cols[k]?.kind === "arrears").reduce((t, n) => t + n, 0);
        const rate = run.find((_, k) => cols[k]?.kind === "rate");
        if (rate !== undefined && rate > 0) full = rate;
        colSide = cols[k]?.side;
      } else if (cols.some((c) => c)) {
        // Only a rate or a year-to-date figure is printed: nothing was paid this month.
        amount = 0;
        const rate = run.find((_, k) => cols[k]?.kind === "rate");
        if (rate !== undefined && rate > 0) full = rate;
      } else amount = run.length > 1 && run.slice(0, -1).every((n) => Math.abs(n) <= 366) ? run[run.length - 1] : run[0];

      const label = tidyLabel(cell.str.replace(/\s*:$/, ""));
      const side = colSide ?? sideOf(hdr, cell.x);
      let kind = classify(label);
      // The table says which side a line is on: anything in the earnings column is pay, anything in the
      // deductions column is taken off, whatever its name ("Meal Card", "Perquisite - Loan").
      if (side === "none" && kind?.type !== "employerNps") return;
      if (side === "reimb" && kind?.type !== "total" && kind?.type !== "skip") kind = { type: "earning", key: "other" };
      else if (side === "earn" && (!kind || kind.type === "deduction")) kind = { type: "earning", key: "other" };
      else if (side === "ded" && (!kind || kind.type === "earning")) {
        if (!kind && amount > 0) unknownDed = true;
        kind = { type: "deduction", key: "other" };
      }
      // "Tax Payable", "Net Tax" or "Income Tax u/s 115BAC" listed as a deduction is this month's tax, unless it says annual or to date.
      else if (side === "ded" && kind?.type === "skip" && DEDUCTED_TAX.test(label.toLowerCase()) && !/annual|yearly|ytd|till|to date|so far|project|taxable|total income|employer|balance/i.test(label)) kind = { type: "tds" };
      if (!kind) {
        if (amount > 0) unknown.push({ label, amount, ...(full !== undefined ? { full } : {}), at: earnings.length });
        else skipped.push(label);
        return;
      }
      switch (kind.type) {
        case "earning": {
          const oneOff = ONE_OFF.test(label) || amount < 0;
          if (amount !== 0 || full) {
            earnings.push({
              key: kind.key,
              label,
              amount,
              ...(oneOff ? { oneOff: true } : {}),
              ...(full !== undefined && !oneOff ? { full } : {}),
              ...(side === "reimb" || /reimburs/i.test(label) ? { taxFree: true } : {}),
            });
          }
          if (arrears) earnings.push({ key: "other", label: `${label} (arrears)`, amount: arrears, oneOff: true });
          break;
        }
        case "lop":
          lop += amount;
          break;
        case "deduction":
          if (amount) {
            const line = { key: kind.key, label, amount };
            deductions.push(line);
            if (side === "any" && kind.key === "other") untitled.add(line);
          }
          break;
        case "tds":
          tds = (tds ?? 0) + amount;
          break;
        case "employerNps":
          if (amount > 0) npsLines.push(amount);
          break;
        case "total":
          totals[kind.which] ??= amount;
          break;
        case "annual":
          annualPrinted ??= amount;
          break;
      }
    });
  });

  // The slip's own totals say what a line we don't know is: if the pay lines fall short of the gross by exactly its
  // amount, it is pay (a new allowance); if the deductions fall short, it was taken off.
  const paidSum = () => earnings.reduce((t, e) => t + e.amount, 0);
  const takenSum = () => deductions.reduce((t, d) => t + d.amount, 0) + (tds ?? 0) + lop;
  const claim = (pool: { label: string; amount: number }[], gap: number) => {
    const hit = gap > 1 ? sumTo(pool.map((u) => u.amount), gap) : null;
    return hit ? hit.map((i) => pool[i]) : [];
  };
  const asPay = (u: (typeof unknown)[number], shift: number) => {
    const oneOff = ONE_OFF.test(u.label);
    earnings.splice(u.at + shift, 0, { key: "other", label: u.label, amount: u.amount, ...(oneOff ? { oneOff: true } : u.full !== undefined ? { full: u.full } : {}), ...(/reimburs/i.test(u.label) ? { taxFree: true } : {}) });
  };
  const payGap = totals.gross !== undefined ? totals.gross - paidSum() : totals.net !== undefined ? totals.net - (paidSum() - takenSum()) : 0;
  let isPay = claim(unknown, payGap);
  // "Club Membership" with no table heading reads as a deduction; the totals can show it was pay.
  if (!isPay.length && payGap > 1) {
    const soft = deductions.filter((d) => untitled.has(d) && !/recover|deduct|loan|advance|\bemi\b/i.test(d.label));
    const all = claim([...unknown, ...soft], payGap);
    for (const d of soft.filter((x) => all.includes(x))) {
      deductions.splice(deductions.indexOf(d), 1);
      unknown.push({ label: d.label, amount: d.amount, at: earnings.length });
    }
    isPay = unknown.filter((u) => all.some((a) => a.label === u.label && a.amount === u.amount));
  }
  unknown.filter((u) => isPay.includes(u)).forEach(asPay);
  const left = unknown.filter((u) => !isPay.includes(u));
  const cutGap = totals.deductions !== undefined ? totals.deductions - takenSum() : totals.net !== undefined ? paidSum() - takenSum() - totals.net : 0;
  const isCut = claim(left, cutGap);
  for (const u of isCut) deductions.push({ key: "other", label: u.label, amount: u.amount });
  if (isCut.length) unknownDed = true;
  skipped.push(...left.filter((u) => !isCut.includes(u)).map((u) => u.label));

  const warnings: string[] = [];
  if (!earnings.some((e) => e.key === "basic")) {
    // No line called "basic": a consolidated or fixed salary. Trusted only when the slip's own net pay agrees.
    const taken = deductions.reduce((t, d) => t + d.amount, 0) + (tds ?? 0) + lop;
    const paid = earnings.reduce((t, e) => t + e.amount, 0);
    const agrees = (gross: number) => gross > 0 && totals.net !== undefined && Math.abs(gross - taken - totals.net) <= 2;
    const regular = earnings.filter((e) => !e.oneOff && !e.taxFree && e.amount > 0);
    if (regular.length && agrees(paid)) {
      const biggest = regular.reduce((a, b) => (b.amount > a.amount ? b : a));
      biggest.key = "basic";
      warnings.push(`No basic pay line was found, so "${biggest.label}" is taken as basic pay.`);
    } else if (!earnings.length && totals.gross !== undefined && agrees(totals.gross)) {
      earnings.push({ key: "basic", label: "Gross salary", amount: totals.gross });
      warnings.push("The slip shows only a gross salary, so all of it is taken as basic pay.");
    } else
      throw new PayslipError("We couldn't find the pay lines (basic pay, allowances, deductions) in this PDF. Is it a monthly payslip?");
  }

  // Days not paid with no full-month column: the full month is this month's pay scaled up by the days.
  // A mid-month joiner's first payslip works the same way.
  if (!earnings.some((e) => e.full) && lop === 0 && days.paid && days.month && days.paid < days.month && days.month >= 28 && days.month <= 31) {
    const scale = days.month / days.paid;
    for (const e of earnings) if (!e.oneOff && !e.taxFree && !VARIABLE.test(e.label) && e.amount > 0) e.full = Math.round(e.amount * scale * 100) / 100;
  }

  // Employer NPS shown twice (as pay and as a deduction, or in two tables) is one contribution.
  const nps = [...new Set(npsLines)].reduce((t, n) => t + n, 0);
  let grossMonthly = earnings.reduce((t, e) => t + e.amount, 0);
  const dedSum = () => deductions.reduce((t, d) => t + d.amount, 0) + (tds ?? 0) + lop;
  // Employer NPS routed through salary: the slip's gross and its deductions both include it, and it
  // cancels out of take-home. It is the employer's contribution, so it is left out of both.
  const routed =
    nps > 0 && totals.gross !== undefined && totals.deductions !== undefined && totals.gross - grossMonthly >= nps - 2 && totals.deductions - dedSum() >= nps - 2;
  const grossTotal = totals.gross !== undefined ? totals.gross - (routed ? nps : 0) : undefined;
  const dedTotal = totals.deductions !== undefined ? totals.deductions - (routed ? nps : 0) : undefined;
  let leftOver = false;
  // Lines we didn't recognise still count if the slip's own total says so.
  const taxedGross = earnings.filter((e) => !e.taxFree).reduce((t, e) => t + e.amount, 0);
  if (grossTotal !== undefined && grossTotal - taxedGross > 1 && grossTotal - grossMonthly > 1) {
    const extra = Math.round((grossTotal - grossMonthly) * 100) / 100;
    earnings.push({ key: "other", label: "Other earnings", amount: extra });
    leftOver = true;
    warnings.push(`Some earnings lines weren't recognised; we added ${Math.round(extra)} as other taxable pay.`);
    grossMonthly += extra;
  }
  if (lop > 0) {
    earnings.push({ key: "other", label: "Less: unpaid leave (LOP)", amount: -lop, oneOff: true });
    grossMonthly -= lop;
  }
  if (dedTotal !== undefined && dedTotal - dedSum() > 1) {
    const extra = Math.round((dedTotal - dedSum()) * 100) / 100;
    deductions.push({ key: "other", label: "Other deductions", amount: extra });
    leftOver = true;
    warnings.push(`Some deduction lines weren't recognised; we added ${Math.round(extra)} as other deductions.`);
  }
  const net = Math.round((grossMonthly - deductions.reduce((t, d) => t + d.amount, 0) - (tds ?? 0)) * 100) / 100;
  const ok = totals.net !== undefined && Math.abs(totals.net - net) <= 2 && !leftOver;
  // When every line adds up to the printed net pay, a missing tax line simply means no tax was cut.
  if (tds === null && !ok) warnings.push(NO_TAX_LINE);
  if (totals.net !== undefined && Math.abs(totals.net - net) > 2)
    warnings.push(`The slip's net pay (${totals.net}) doesn't match its lines (${Math.round(net)}). Check the numbers below.`);
  if (routed) warnings.push(`Employer NPS of ${nps} a month is paid through salary and back out; it is the employer's contribution, so it is left out of your pay.`);
  if (skipped.length) warnings.push(`Not used: ${[...new Set(skipped)].slice(0, 4).join(", ")}.`);

  const year = yearlyGross(earnings, annualPrinted);
  warnings.push(...year.warnings);
  const annualGross = year.annualGross;

  const text = rows.map((r) => r.map((c) => c.str).join(" "));
  const month = findMonth(text);
  const joined = details.joined ? isoDate(details.joined) : null;
  // A first payslip after joining mid-month is short because of the joining date, not unpaid leave.
  if (joined && month && monthOrder(month) === Number(joined.slice(0, 4)) * 12 + Number(joined.slice(5, 7)) - 1) {
    const i = warnings.findIndex((w) => w.includes("less than a full month"));
    if (i >= 0) warnings[i] = "You joined during this month, so this payslip pays part of it. The year counts full pay in the other months.";
  }
  const regime = findRegime(text.join(" "));
  if (regime === "old") warnings.push("Your slip says you chose the old tax regime. AprilSe's tax check uses the new regime, so compare both before you decide.");

  return {
    month,
    name: details.name ? tidyName(details.name) : null,
    designation: details.designation ?? null,
    location: details.location ?? null,
    employer: findEmployer(rows, details.employer),
    previous: prev.gross > 0 ? prev : null,
    annualGross,
    annualGrossPrinted: year.printed,
    earnings,
    deductions,
    tds: Math.round((tds ?? 0) * 100) / 100,
    employerNps: nps,
    grossMonthly: Math.round(grossMonthly * 100) / 100,
    net,
    raise: findRaise(text, annualGross),
    warnings,
    regime,
    joined,
    check: { taxLine: tds !== null, netPrinted: totals.net ?? null, ok: ok && !(unknownDed && tds === null && annualGross > TAX_LIKELY) },
  };
}

/** Above this salary the new regime charges tax, so a payslip with no tax line deserves a second look. */
const TAX_LIKELY = 12_75_000;

export const NO_TAX_LINE = "No income tax (TDS) line was found, so we took it as ₹0.";

/** True when the read should be checked again: the tax line is missing, or the lines don't add up to the slip's net pay. */
export function isDoubtful(slip: Pick<PayslipRead, "check">): boolean {
  return Boolean(slip.check && !slip.check.ok);
}

/**
 * The better of two reads of the same payslip. The rules' read stands unless the AI's read agrees with the
 * slip's printed net pay and the rules' read doesn't, or the AI found a tax line the rules missed.
 */
export function betterRead(device: PayslipRead, ai: PayslipRead | undefined): PayslipRead {
  if (!ai || !isDoubtful(device)) return device;
  const printed = device.check?.netPrinted ?? ai.check?.netPrinted ?? null;
  const agrees = (s: PayslipRead) => printed !== null && Math.abs(s.net - printed) <= 2;
  const foundTax = !device.check?.taxLine && ai.tds > 0 && (printed === null || agrees(ai));
  if (!foundTax && !(ai.check?.ok && agrees(ai))) return device;
  // The rules read more of the small print (old employer, joining date); keep what the AI left out.
  return { ...ai, month: ai.month ?? device.month, name: device.name ?? ai.name, employer: device.employer ?? ai.employer, joined: ai.joined ?? device.joined, previous: device.previous, regime: ai.regime ?? device.regime, location: ai.location ?? device.location, designation: ai.designation ?? device.designation, employerNps: ai.employerNps || device.employerNps };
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
  const monthYear = (l: string) => {
    const d = l.match(MM_YYYY);
    return d ? `${MONTH_NAMES[Number(d[1]) - 1]} ${d[2]}` : null;
  };
  for (const pick of [
    () => lines.filter(about).map(named),
    () => lines.filter(other).map(named),
    () => lines.filter((l) => /period|pay date|month/i.test(l)).map(dated),
    () => lines.filter(about).map(monthYear),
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

/** Numbers the person corrected on the check screen: one per earning and deduction line, and the tax. */
export type Corrections = { earnings: number[]; deductions: number[]; tds: number };

/** The payslip with the person's own corrections, and everything that follows from them worked out again. */
export function correctSlip(slip: PayslipRead, c: Corrections): PayslipRead {
  const money = (n: number | undefined, was: number) => (Number.isFinite(n) && n! >= 0 ? Math.round(n!) : was);
  const earnings = slip.earnings.map((e, i) => {
    const amount = money(c.earnings[i], e.amount);
    // A corrected line is taken as the month's amount, so an old full-month figure no longer applies.
    return amount === e.amount ? e : { ...e, amount, full: undefined };
  });
  const deductions = slip.deductions.map((d, i) => ({ ...d, amount: money(c.deductions[i], d.amount) }));
  const tds = money(c.tds, slip.tds);
  const add = (xs: { amount: number }[]) => xs.reduce((t, x) => t + x.amount, 0);
  const year = yearlyGross(earnings, slip.annualGrossPrinted ? slip.annualGross : null);
  const grossMonthly = add(earnings);
  return {
    ...slip,
    earnings,
    deductions,
    tds,
    grossMonthly,
    net: grossMonthly - add(deductions) - tds,
    annualGross: year.annualGross,
    annualGrossPrinted: year.printed,
    // The person has checked it: the reader's own doubts no longer apply.
    warnings: [],
    check: undefined,
  };
}

/**
 * The deduction that could be the income tax under a name AprilSe doesn't know: no tax was read, the salary
 * is high enough that tax is normally cut, and the line isn't a deduction AprilSe recognises. The biggest one,
 * or -1. The person decides; AprilSe never moves it on its own.
 */
export function maybeTax(slip: PayslipRead): number {
  if (slip.tds > 0 || slip.annualGross <= TAX_LIKELY) return -1;
  let best = -1;
  slip.deductions.forEach((d, i) => {
    if (d.key === "other" && d.amount > 0 && !deductionKind(d.label) && (best < 0 || d.amount > slip.deductions[best].amount)) best = i;
  });
  return best;
}

/** The payslip with one deduction counted as its income tax. Take-home stays the same. */
export function countAsTax(slip: PayslipRead, i: number): PayslipRead {
  const line = slip.deductions[i];
  if (!line) return slip;
  const deductions = slip.deductions.filter((_, k) => k !== i);
  return { ...slip, deductions, tds: slip.tds + line.amount, warnings: slip.warnings.filter((w) => w !== NO_TAX_LINE), check: undefined };
}
