// Leaving a job: the full and final settlement (FNF), and an advance on it.
// The settlement adds what the company still owes (days worked in the last month, leave encashment,
// gratuity, a pending bonus, bills) and takes off what the person owes (notice not served, assets not
// returned, loans) and the tax on it. SalarySe can advance part of it before the company pays: 80% at
// most, because the company's own deductions (a damaged laptop, say) can make the settlement smaller.
import { salaryTax } from "./tax";

export type FnfInput = {
  /** Regular pay a month, before deductions. */
  monthlyGross: number;
  /** Basic pay plus dearness allowance a month. */
  monthlyBasicDa: number;
  /** "2019-06-01" */
  joined: string;
  /** Last working day, "2027-01-31". */
  lastDay: string;
  /** Notice the contract asks for, and notice served, in days. */
  noticeDays: number;
  servedDays: number;
  /** What the company recovers a day of notice not served on: gross pay (most common) or basic. */
  recoveryOn?: "gross" | "basic";
  /** Earned leave left to encash, in days. */
  leaveDays: number;
  /** Bonus or variable pay the company has said it will pay in the settlement. */
  bonus?: number;
  /** Bills submitted and approved but not yet paid back (travel, phone). Not taxed. */
  reimbursements?: number;
  /** Laptop, phone or ID card: returned yet? And what the company would recover if not, or for damage. */
  assetsReturned: boolean;
  assetRecovery?: number;
  /** Salary advance or company loan still to repay. */
  loans?: number;
  /** A fixed-term contract: gratuity after one year, for the time worked. */
  fixedTerm?: boolean;
  /** Pay already received this tax year before the last month; by default the monthly pay for those months. */
  paidThisYear?: number;
};

export type FnfLine = {
  key: "salary" | "leave" | "gratuity" | "bonus" | "bills" | "notice" | "assets" | "loans" | "tax";
  amount: number;
  /** Pay already earned (certain), pay that depends on company policy, or a deduction. */
  kind: "earned" | "policy" | "minus";
};

export type Gratuity = {
  eligible: boolean;
  /** Service as worked: whole years and days over. */
  serviceYears: number;
  serviceDays: number;
  /** Years paid for: whole years, plus one if more than six months over. Fixed-term: years and part of a year. */
  yearsPaid: number;
  /** Pay a month the gratuity is worked on: basic + DA, raised to half of pay under the labour codes. */
  wages: number;
  /** True when basic + DA was under half of pay, so half of pay was used. */
  halfRule: boolean;
  amount: number;
};

export type AdvanceOffer = {
  eligible: boolean;
  /** Why not, when not eligible. */
  why?: "owes" | "small";
  amount: number;
  /** Share of the settlement advanced: 60% to 80%. */
  share: number;
  /** What brought the share down from 80%. */
  lowered: ("policy" | "assets" | "notice")[];
  /** Most SalarySe advances: two months' pay, and never more than ₹5 lakh. */
  limit: number;
  limitedBy: "share" | "limit";
};

export type FnfResult = {
  lines: FnfLine[];
  earned: number;
  policy: number;
  deductions: number;
  tax: number;
  /** What the company should pay, after its deductions and tax. Negative: the person owes the company. */
  net: number;
  daysInLastMonth: number;
  daysWorkedInLastMonth: number;
  noticeShortDays: number;
  gratuity: Gratuity;
  leaveTaxFree: number;
  /** Wages are due within two working days of the last day (Code on Wages), gratuity within 30 days. */
  wagesDueBy: string;
  gratuityDueBy: string;
  advance: AdvanceOffer;
};

/** Gratuity is tax-free up to ₹20 lakh; leave encashment on leaving, up to ₹25 lakh in a working life. */
export const GRATUITY_CAP = 20_00_000;
export const LEAVE_TAX_FREE_CAP = 25_00_000;
export const ADVANCE_MAX = 5_00_000;
export const ADVANCE_MIN = 5_000;

const DAY = 86_400_000;
const parse = (iso: string) => {
  const m = iso.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  return m ? Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : NaN;
};
const iso = (t: number) => new Date(t).toISOString().slice(0, 10);
const round = Math.round;

/** Whole years of service between two dates (the last day counts as worked), and the days over. */
export function service(joined: string, lastDay: string): { years: number; days: number; totalDays: number } {
  const a = new Date(parse(joined));
  const b = parse(lastDay) + DAY; // the last day is a day worked
  let years = new Date(b).getUTCFullYear() - a.getUTCFullYear();
  const anniversary = (y: number) => Date.UTC(a.getUTCFullYear() + y, a.getUTCMonth(), a.getUTCDate());
  if (anniversary(years) > b) years--;
  years = Math.max(0, years);
  return { years, days: round((b - anniversary(years)) / DAY), totalDays: round((b - a.getTime()) / DAY) };
}

/**
 * Gratuity: 15 days' wages for each year of service, at 26 working days a month, up to ₹20 lakh.
 * Needs 5 years (4 years and 240 days counts), or 1 year on a fixed-term contract.
 * Under the labour codes (since 21 Nov 2025), if basic + DA is under half of pay, half of pay is used.
 */
export function gratuity(input: Pick<FnfInput, "joined" | "lastDay" | "monthlyGross" | "monthlyBasicDa" | "fixedTerm">): Gratuity {
  const s = service(input.joined, input.lastDay);
  const halfRule = input.monthlyBasicDa < input.monthlyGross / 2;
  const wages = halfRule ? input.monthlyGross / 2 : input.monthlyBasicDa;
  const eligible = input.fixedTerm ? s.years >= 1 : s.years >= 5 || (s.years === 4 && s.days >= 240);
  const yearsPaid = input.fixedTerm ? Math.round((s.totalDays / 365) * 100) / 100 : s.years + (s.days > 182 ? 1 : 0);
  const amount = eligible ? Math.min(GRATUITY_CAP, round((wages * 15 * yearsPaid) / 26)) : 0;
  return { eligible, serviceYears: s.years, serviceDays: s.days, yearsPaid: eligible ? yearsPaid : 0, wages: round(wages), halfRule, amount };
}

/** Two working days after a date, skipping Saturdays and Sundays (public holidays aren't counted). */
export function workingDaysAfter(isoDay: string, n: number): string {
  let t = parse(isoDay);
  let left = n;
  while (left > 0) {
    t += DAY;
    const d = new Date(t).getUTCDay();
    if (d !== 0 && d !== 6) left--;
  }
  return iso(t);
}

/** The tax year (by its first year) a date falls in, and how many whole months of it come before that date's month. */
function monthsBefore(isoDay: string): number {
  const d = new Date(parse(isoDay));
  const m = d.getUTCMonth();
  return m >= 3 ? m - 3 : m + 9;
}

export function fnfEstimate(input: FnfInput): FnfResult {
  const gross = Math.max(0, input.monthlyGross);
  const basic = Math.max(0, Math.min(input.monthlyBasicDa, gross));
  const last = new Date(parse(input.lastDay));
  const daysInLastMonth = new Date(Date.UTC(last.getUTCFullYear(), last.getUTCMonth() + 1, 0)).getUTCDate();
  const daysWorkedInLastMonth = last.getUTCDate();

  // What the company owes.
  const salary = round((gross * daysWorkedInLastMonth) / daysInLastMonth);
  const leave = round((basic / 30) * Math.max(0, input.leaveDays));
  const grat = gratuity({ ...input, monthlyBasicDa: basic, monthlyGross: gross });
  const bonus = Math.max(0, input.bonus ?? 0);
  const bills = Math.max(0, input.reimbursements ?? 0);

  // What the person owes.
  const noticeShortDays = Math.max(0, input.noticeDays - input.servedDays);
  const notice = round((((input.recoveryOn ?? "gross") === "gross" ? gross : basic) / 30) * noticeShortDays);
  const assets = Math.max(0, input.assetRecovery ?? 0);
  const loans = Math.max(0, input.loans ?? 0);

  // Tax: on the last month's salary, the bonus, and leave encashment and gratuity above their tax-free limits.
  // Leave encashment is tax-free up to the least of: what's paid, 10 months' basic, 30 days a year of service, ₹25 lakh.
  const s = service(input.joined, input.lastDay);
  const leaveTaxFree = Math.min(leave, 10 * basic, (basic / 30) * Math.min(input.leaveDays, 30 * s.years), LEAVE_TAX_FREE_CAP);
  const taxable = salary + bonus + Math.max(0, leave - leaveTaxFree) + Math.max(0, grat.amount - GRATUITY_CAP);
  const before = Math.max(0, input.paidThisYear ?? gross * monthsBefore(input.lastDay));
  const tax = salaryTax({ grossSalary: before + taxable }).total - salaryTax({ grossSalary: before }).total;

  const lines: FnfLine[] = [
    { key: "salary" as const, amount: salary, kind: "earned" as const },
    { key: "bills" as const, amount: bills, kind: "earned" as const },
    { key: "leave" as const, amount: leave, kind: "policy" as const },
    { key: "gratuity" as const, amount: grat.amount, kind: "policy" as const },
    { key: "bonus" as const, amount: bonus, kind: "policy" as const },
    { key: "notice" as const, amount: notice, kind: "minus" as const },
    { key: "assets" as const, amount: assets, kind: "minus" as const },
    { key: "loans" as const, amount: loans, kind: "minus" as const },
    { key: "tax" as const, amount: tax, kind: "minus" as const },
  ].filter((l) => l.amount > 0 || l.key === "salary");

  const earned = salary + bills;
  const policy = leave + grat.amount + bonus;
  const deductions = notice + assets + loans + tax;
  const net = earned + policy - deductions;

  return {
    lines,
    earned,
    policy,
    deductions,
    tax,
    net,
    daysInLastMonth,
    daysWorkedInLastMonth,
    noticeShortDays,
    gratuity: grat,
    leaveTaxFree: round(leaveTaxFree),
    wagesDueBy: workingDaysAfter(input.lastDay, 2),
    gratuityDueBy: iso(parse(input.lastDay) + 30 * DAY),
    advance: advanceOn({ net, earned, policy, gross, assetsReturned: input.assetsReturned, noticeShortDays }),
  };
}

/**
 * The advance: 80% of the settlement when it's mostly pay already earned and nothing is in dispute,
 * 10 points less for each risk (most of it depends on company policy; assets not returned; notice short),
 * never under 60%. Limited to two months' pay and ₹5 lakh, and only from ₹5,000.
 */
export function advanceOn(f: { net: number; earned: number; policy: number; gross: number; assetsReturned: boolean; noticeShortDays: number }): AdvanceOffer {
  const lowered: AdvanceOffer["lowered"] = [];
  if (f.policy > f.earned) lowered.push("policy");
  if (!f.assetsReturned) lowered.push("assets");
  if (f.noticeShortDays > 0) lowered.push("notice");
  const share = Math.max(6, 8 - lowered.length) / 10;
  const limit = Math.min(ADVANCE_MAX, round(2 * f.gross));
  if (f.net <= 0) return { eligible: false, why: "owes", amount: 0, share, lowered, limit, limitedBy: "share" };
  const byShare = f.net * share;
  const amount = Math.floor(Math.min(byShare, limit) / 100) * 100;
  if (amount < ADVANCE_MIN) return { eligible: false, why: "small", amount: 0, share, lowered, limit, limitedBy: "share" };
  return { eligible: true, amount, share, lowered, limit, limitedBy: byShare > limit ? "limit" : "share" };
}
