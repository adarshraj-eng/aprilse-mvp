// Changed jobs in the middle of the tax year: one person, two employers, one tax bill.
// Each employer cuts tax (TDS) as if its own salary were the whole year's pay. So the ₹75,000
// standard deduction is given twice, and the lower slabs and the ₹12 lakh rebate are used twice.
// The gap shows up at filing time as tax to pay, with interest. This works out the gap from the
// payslips of both jobs and how to close it before March.
import { monthOrder, type PayslipRead, regularMonthly, taxableMonthly } from "./payslip";
import { RULES, salaryTax, taxOnIncome, type SalaryTaxResult } from "./tax";

export const MONTH_NAMES = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

/** "December 2026" from a month number (year × 12 + month index). */
export const monthLabel = (order: number) => `${MONTH_NAMES[order % 12]} ${Math.floor(order / 12)}`;
/** The tax year a month falls in, by its starting year: January 2027 → 2026 (for 2026-27). */
export const taxYearOf = (order: number) => (order % 12 >= 3 ? Math.floor(order / 12) : Math.floor(order / 12) - 1);
export const taxYearLabel = (start: number) => `${start}-${String((start + 1) % 100).padStart(2, "0")}`;
/** April of the tax year to the given month, inclusive. */
export const aprilOf = (start: number) => start * 12 + 3;
export const marchOf = (start: number) => (start + 1) * 12 + 2;
/** Every month from `from` to `to`, inclusive. */
export const monthsBetween = (from: number, to: number) => (to < from ? [] : Array.from({ length: to - from + 1 }, (_, i) => from + i));

const round = Math.round;
/** Round up to the next ₹10, so a monthly top-up always covers the gap. */
const up10 = (n: number) => Math.ceil(n / 10) * 10;

/** Pay a payslip shows for its month: regular pay, one-off pay (bonus), tax cut and employer NPS. */
export type MonthPay = { order: number; gross: number; regular: number; tds: number; employerNps: number; estimated: boolean };

export function monthPayOf(slip: PayslipRead): MonthPay | null {
  const order = monthOrder(slip.month);
  if (order === null) return null;
  return { order, gross: taxableMonthly(slip), regular: regularMonthly(slip), tds: slip.tds, employerNps: slip.employerNps, estimated: false };
}

export type Skipped = { file: string; month: string | null; why: "no-month" | "other-year" | "outside" | "repeat" | "other-person" };

export type JobYear = {
  /** Months at this job in the tax year, oldest first: read from a payslip, or estimated from one. */
  months: MonthPay[];
  gross: number;
  tds: number;
  employerNps: number;
  /** Months filled in from the payslips that were uploaded, because their payslip wasn't. */
  estimated: number;
};

const sum = (months: MonthPay[], k: "gross" | "tds" | "employerNps") => months.reduce((t, m) => t + m[k], 0);

/**
 * A job's months in a range, from the payslips given. A month without a payslip is filled in from the
 * uploaded ones: regular pay, and the tax cut in a month without a bonus (a bonus month's tax is higher).
 * Null when no payslip falls in the range.
 */
export function jobYear(pays: MonthPay[], from: number, to: number): JobYear | null {
  const byMonth = new Map<number, MonthPay>();
  for (const p of pays) if (p.order >= from && p.order <= to && !byMonth.has(p.order)) byMonth.set(p.order, p);
  if (!byMonth.size) return null;
  const known = [...byMonth.values()];
  const plain = known.filter((p) => p.gross === p.regular);
  const basis = plain.length ? plain : known;
  const avg = (k: "regular" | "tds" | "employerNps") => round(basis.reduce((t, p) => t + p[k], 0) / basis.length);
  const months = monthsBetween(from, to).map(
    (order) => byMonth.get(order) ?? { order, gross: avg("regular"), regular: avg("regular"), tds: avg("tds"), employerNps: avg("employerNps"), estimated: true },
  );
  return { months, gross: sum(months, "gross"), tds: sum(months, "tds"), employerNps: sum(months, "employerNps"), estimated: months.filter((m) => m.estimated).length };
}

/** Sorts uploaded old-job payslips into the months that count, and says why the others don't. */
export function sortOldSlips(
  slips: PayslipRead[],
  range: { from: number; to: number },
  person: string | null,
): { pays: MonthPay[]; skipped: Skipped[] } {
  const pays: MonthPay[] = [];
  const skipped: Skipped[] = [];
  const who = (s: string | null) => (s ?? "").toLowerCase().replace(/[^a-z]+/g, " ").trim().split(" ")[0] ?? "";
  for (const s of slips) {
    const file = s.file ?? "";
    const p = monthPayOf(s);
    if (!p) {
      skipped.push({ file, month: s.month, why: "no-month" });
      continue;
    }
    // A payslip for someone else (first names differ) is never added to this person's year.
    if (person && s.name && who(s.name) && who(person) && who(s.name) !== who(person)) skipped.push({ file, month: s.month, why: "other-person" });
    else if (taxYearOf(p.order) !== taxYearOf(range.to)) skipped.push({ file, month: s.month, why: "other-year" });
    else if (p.order < range.from || p.order > range.to) skipped.push({ file, month: s.month, why: "outside" });
    else if (pays.some((q) => q.order === p.order)) skipped.push({ file, month: s.month, why: "repeat" });
    else pays.push(p);
  }
  return { pays: pays.sort((a, b) => a.order - b.order), skipped };
}

export type SwitchInput = {
  /** First month at the new job. */
  joined: number;
  /** The new job's payslip on screen. */
  current: MonthPay;
  /** Other payslips from the new job (same person), for months before the one on screen. */
  newJobSlips?: MonthPay[];
  /** The old job's pay in this tax year: from its payslips, or typed from Form 16 or its last payslip. */
  old: { gross: number; tds: number; employerNps?: number };
};

export type SwitchStatus = "no-overlap" | "on-track" | "short" | "over";

export type SwitchResult = {
  status: SwitchStatus;
  taxYear: string;
  /** The whole year's tax on both jobs' pay, worked out once. */
  correct: SalaryTaxResult;
  /** What the new employer would work out if it knew only its own pay. */
  newAlone: SalaryTaxResult;
  old: { gross: number; tds: number; employerNps: number };
  next: {
    months: number;
    gross: number;
    /** Tax cut so far plus this payslip's tax every month until March. */
    tdsProjected: number;
    employerNps: number;
    /** Payslips from the new job used for past months (the rest are taken as like this one). */
    fromSlips: number;
  };
  /** Old job's tax plus the new job's, to March, as things stand. */
  projectedCut: number;
  /** Tax still to pay (positive) or cut too much (negative), when nothing changes. */
  gap: number;
  /** The new employer seems to know about the old job (it cuts about the right tax), or seems not to. */
  employerKnows: "yes" | "no" | "unclear";
  /** Why the gap is there: the deduction given twice, and the lower slabs (and rebate) used twice. */
  causes: { doubleDeduction: number; splitSlabs: number };
  /** Payroll months left after this payslip, until March. */
  monthsLeft: number;
  /** Extra tax a month the new employer should cut from next month to close the gap (or cut less, if negative). */
  perMonth: number;
  /** Tax the new employer should cut each month from next month, in all. */
  newMonthlyTds: number;
  /** Rough interest at filing time (31 July) if the gap is left open: 1% a month for late advance tax. */
  interestIfLeft: number;
  /** Tax still to pay at filing, if the gap is left open. */
  dueAtFiling: number;
};

/** Leeway before a gap matters: ₹1,000 or 5% of the year's tax, whichever is more. */
export const switchLeeway = (yearTax: number) => Math.max(1_000, yearTax * 0.05);

/**
 * Interest for paying the year's tax late, if the gap is paid when filing by 31 July:
 * 1% a month on each advance-tax instalment missed (15% by June, 45% by September, 75% by December,
 * 100% by March), plus 1% a month from April to July on the whole amount. Only when ₹10,000 or more is due.
 */
export function lateInterest(due: number): number {
  if (due < 10_000) return 0;
  const a = Math.floor(due / 100) * 100;
  const part = (share: number) => Math.floor((a * share) / 100) * 100;
  const deferred = 0.03 * part(0.15) + 0.03 * part(0.45) + 0.03 * part(0.75) + 0.01 * part(1);
  const late = 0.01 * 4 * a;
  return round(deferred + late);
}

export function switchCheck(input: SwitchInput): SwitchResult {
  const { current, joined } = input;
  const start = taxYearOf(current.order);
  const march = marchOf(start);
  const old = { gross: Math.max(0, input.old.gross), tds: Math.max(0, input.old.tds), employerNps: Math.max(0, input.old.employerNps ?? 0) };

  // The new job, month by month to March: its payslips where uploaded, this payslip's pay for the rest.
  const joinedAt = Math.max(joined, aprilOf(start));
  const slipFor = new Map((input.newJobSlips ?? []).filter((p) => p.order >= joinedAt && p.order < current.order).map((p) => [p.order, p]));
  slipFor.set(current.order, current);
  const nextMonths = monthsBetween(joinedAt, march).map(
    (order) =>
      slipFor.get(order) ??
      // Before this payslip: like it (regular pay). After it: regular pay and this month's tax.
      { order, gross: current.regular, regular: current.regular, tds: current.tds, employerNps: current.employerNps, estimated: true },
  );
  const next = {
    months: nextMonths.length,
    gross: sum(nextMonths, "gross"),
    tdsProjected: sum(nextMonths, "tds"),
    employerNps: sum(nextMonths, "employerNps"),
    fromSlips: slipFor.size,
  };

  // Employer NPS paid outside salary is salary and a deduction at once, so it adds nothing to taxable pay
  // (up to its 14% limit): it is added to the year's salary and taken off again.
  const correct = salaryTax({ grossSalary: old.gross + next.gross + old.employerNps + next.employerNps, employerNps: old.employerNps + next.employerNps });
  const newAlone = salaryTax({ grossSalary: next.gross + next.employerNps, employerNps: next.employerNps });
  const projectedCut = old.tds + next.tdsProjected;
  const gap = correct.total - projectedCut;

  // Does the new employer's monthly tax look like "knows about the old job" or "doesn't"?
  const ifUnaware = newAlone.total / next.months;
  const ifAware = Math.max(0, correct.total - old.tds) / next.months;
  const near = (a: number, b: number) => Math.abs(a - b) <= Math.max(300, b * 0.1);
  const employerKnows: SwitchResult["employerKnows"] =
    near(current.tds, ifAware) && !near(current.tds, ifUnaware) ? "yes" : near(current.tds, ifUnaware) && !near(current.tds, ifAware) ? "no" : "unclear";

  // The gap, split by cause. The standard deduction given twice: tax on the year with ₹75,000 more taken off.
  const twice = Math.min(RULES.standardDeduction, next.gross, old.gross);
  const withTwice = taxOnIncome(Math.max(0, correct.taxableIncome - twice)).total;
  const doubleDeduction = old.gross > 0 && employerKnows !== "yes" ? Math.max(0, Math.min(gap, correct.total - withTwice)) : 0;
  const splitSlabs = Math.max(0, gap - doubleDeduction);

  const monthsLeft = Math.max(0, march - current.order);
  const leeway = switchLeeway(correct.total);
  const status: SwitchStatus =
    joined <= aprilOf(start) || old.gross === 0 ? "no-overlap" : gap > leeway ? "short" : gap < -leeway ? "over" : "on-track";
  const perMonth = monthsLeft > 0 && status !== "on-track" && status !== "no-overlap" ? (gap > 0 ? up10(gap / monthsLeft) : -Math.floor(-gap / monthsLeft / 10) * 10) : 0;
  const newMonthlyTds = Math.max(0, current.tds + perMonth);
  const dueAtFiling = Math.max(0, gap);

  return {
    status,
    taxYear: taxYearLabel(start),
    correct,
    newAlone,
    old,
    next,
    projectedCut,
    gap,
    employerKnows,
    causes: { doubleDeduction, splitSlabs },
    monthsLeft,
    perMonth,
    newMonthlyTds,
    interestIfLeft: lateInterest(dueAtFiling),
    dueAtFiling,
  };
}

/** The joining date on a payslip, as a month number, if it falls in the payslip's tax year after April. */
export function joinedThisYear(slip: PayslipRead): number | null {
  const at = monthOrder(slip.month);
  const joined = slip.joined ? isoToOrder(slip.joined) : null;
  if (at === null || joined === null) return null;
  return taxYearOf(joined) === taxYearOf(at) && joined > aprilOf(taxYearOf(at)) && joined <= at ? joined : null;
}

/** "2026-10-01" → the month number for October 2026. */
export function isoToOrder(iso: string): number | null {
  const m = iso.match(/^(\d{4})-(\d{2})-\d{2}$/);
  if (!m) return null;
  const month = Number(m[2]);
  return month >= 1 && month <= 12 ? Number(m[1]) * 12 + month - 1 : null;
}

/**
 * When the new job's payslip prints the old job's pay and tax (its Form 12B figures), the tax this job
 * should cut each month: the year's tax on both jobs, less what the old job cut, spread over the months here.
 */
export function printedSwitchTds(slip: PayslipRead): { yearTax: number; expectedMonthly: number; employer: string | null } | null {
  const prev = slip.previous;
  const current = monthPayOf(slip);
  const joined = joinedThisYear(slip);
  if (!prev || prev.gross <= 0 || !current || joined === null) return null;
  const r = switchCheck({ current, joined, old: { gross: prev.gross, tds: prev.tds } });
  return { yearTax: r.correct.total, expectedMonthly: Math.max(0, r.correct.total - prev.tds) / r.next.months, employer: prev.employer };
}
