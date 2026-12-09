// Year so far: with several months uploaded, compares the tax cut in those months with the tax due
// for them under the rules engine. Uses only the months uploaded in the same tax year (April to March).
import { monthOrder, type PayslipRead } from "./payslip";
import { salaryTax } from "./tax";

export type YearSoFar = {
  /** "2026-27" */
  taxYear: string;
  months: number;
  from: string;
  to: string;
  tdsCut: number;
  taxDue: number;
  status: "ok" | "too-low" | "too-high" | "wrongly-cut";
  /** Take-home month by month, oldest first, for the trend. */
  trend: { month: string; takeHome: number }[];
};

const taxYearStart = (order: number) => {
  const year = Math.floor(order / 12);
  return order % 12 >= 3 ? year : year - 1; // April (index 3) starts the tax year
};

/** Who a payslip belongs to, so different people's payslips are never added together. */
export const personKey = (s: PayslipRead) => (s.name ?? "").toLowerCase().replace(/[^a-zऀ-ॿ]+/g, " ").trim();

/** The same person's payslips in the chosen month's tax year, up to that month, oldest first. */
export function monthsSoFar(slips: PayslipRead[], active: PayslipRead): PayslipRead[] {
  const at = monthOrder(active.month);
  if (at === null) return [];
  const start = taxYearStart(at);
  const who = personKey(active);
  return slips
    .filter((s) => {
      const o = monthOrder(s.month);
      return o !== null && o <= at && taxYearStart(o) === start && personKey(s) === who;
    })
    .sort((a, b) => monthOrder(a.month)! - monthOrder(b.month)!);
}

/** Year so far for the same person, up to the chosen month; null with fewer than two months in that tax year. */
export function yearSoFar(slips: PayslipRead[], active: PayslipRead): YearSoFar | null {
  const inYear = monthsSoFar(slips, active);
  if (inYear.length < 2) return null;
  const start = taxYearStart(monthOrder(active.month)!);

  const tdsCut = inYear.reduce((t, s) => t + s.tds, 0);
  // Each month's share of the yearly tax on that month's salary.
  const taxDue = Math.round(inYear.reduce((t, s) => t + salaryTax({ grossSalary: s.annualGross }).total / 12, 0));
  const leeway = Math.max(500, taxDue * 0.1);
  let status: YearSoFar["status"] = "ok";
  if (taxDue === 0 && tdsCut > 0) status = "wrongly-cut";
  else if (tdsCut < taxDue - leeway) status = "too-low";
  else if (tdsCut > taxDue + leeway) status = "too-high";

  return {
    taxYear: `${start}-${String((start + 1) % 100).padStart(2, "0")}`,
    months: inYear.length,
    from: inYear[0].month!,
    to: inYear[inYear.length - 1].month!,
    tdsCut,
    taxDue,
    status,
    trend: inYear.map((s) => ({ month: s.month!, takeHome: s.net })),
  };
}
