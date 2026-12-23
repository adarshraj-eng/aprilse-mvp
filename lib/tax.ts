// AprilSe tax rules engine: new tax regime, 2026-27 rates.
// All tax maths lives here. The AI layer only explains these numbers; it never calculates tax.
// Figures are estimates for salaried employees and should be confirmed by a CA.

export const RULES = {
  year: "2026-27",
  regime: "New tax regime",
  standardDeduction: 75_000,
  // [upper limit of the slab, rate]; the last slab has no upper limit.
  slabs: [
    [4_00_000, 0],
    [8_00_000, 0.05],
    [12_00_000, 0.1],
    [16_00_000, 0.15],
    [20_00_000, 0.2],
    [24_00_000, 0.25],
    [Infinity, 0.3],
  ] as const,
  rebateIncomeLimit: 12_00_000, // tax is nil if taxable income is at or below this
  rebateMax: 60_000,
  // Surcharge on very high incomes (capped at 25% in the new regime).
  surcharge: [
    [50_00_000, 0.1],
    [1_00_00_000, 0.15],
    [2_00_00_000, 0.25],
  ] as const,
  cess: 0.04,
  employerNpsRate: 0.14, // share of basic + DA an employer can put in NPS, deductible in the new regime
  retirementCap: 7_50_000, // employer PF + NPS + superannuation above this is taxable
} as const;

/** Gross salary at which tax becomes nil: ₹12L taxable + ₹75,000 standard deduction. */
export const ZERO_TAX_GROSS = RULES.rebateIncomeLimit + RULES.standardDeduction;

export type WorkingKey = "salary" | "bills" | "std" | "nps" | "other" | "taxable" | "slab" | "rebate" | "relief" | "surcharge" | "cess" | "total";
export type WorkingLine = { key: WorkingKey; label: string; amount: number; note?: string };

export type TaxBreakdown = {
  taxableIncome: number;
  slabTax: number;
  rebate: number;
  marginalRelief: number;
  surcharge: number;
  cess: number;
  total: number;
};

export type SalaryTaxInput = {
  /** Total salary for the year, including any employer NPS contribution routed through salary. */
  grossSalary: number;
  /** Employer contribution to NPS for the year (deductible up to 14% of basic). */
  employerNps?: number;
  /** Tax-free allowances, such as SmartPerks spends on fuel, meals and phone. */
  exemptReimbursements?: number;
  /** Other taxable income, such as fees from outside work. */
  otherIncome?: number;
};

export type SalaryTaxResult = TaxBreakdown & {
  grossSalary: number;
  standardDeduction: number;
  employerNps: number;
  exemptReimbursements: number;
  otherIncome: number;
  monthlyTax: number;
  working: WorkingLine[];
};

const round = (n: number) => Math.round(n);

/** Tax by slab before rebate, surcharge and cess. */
export function slabTax(taxable: number): number {
  let tax = 0;
  let lower = 0;
  for (const [upper, rate] of RULES.slabs) {
    if (taxable <= lower) break;
    tax += (Math.min(taxable, upper) - lower) * rate;
    lower = upper;
  }
  return tax;
}

function surchargeRate(taxable: number): number {
  let rate = 0;
  for (const [above, r] of RULES.surcharge) if (taxable > above) rate = r;
  return rate;
}

/** Surcharge, limited by marginal relief so tax never jumps by more than the income above a threshold. */
function surchargeFor(taxable: number, baseTax: number): number {
  const rate = surchargeRate(taxable);
  if (rate === 0) return 0;
  const threshold = [...RULES.surcharge].reverse().find(([above]) => taxable > above)![0];
  const taxAtThreshold = slabTax(threshold) * (1 + surchargeRate(threshold));
  const cap = taxAtThreshold + (taxable - threshold);
  return Math.max(0, Math.min(baseTax * rate, cap - baseTax));
}

/** Tax on a taxable income: slabs, then the ₹12L rebate or marginal relief, surcharge and 4% cess. */
export function taxOnIncome(taxableIncome: number): TaxBreakdown {
  const taxable = Math.max(0, taxableIncome);
  const slab = slabTax(taxable);
  let rebate = 0;
  let marginalRelief = 0;
  if (taxable <= RULES.rebateIncomeLimit) {
    rebate = Math.min(slab, RULES.rebateMax);
  } else {
    // Just above ₹12L, tax cannot be more than the income above ₹12L.
    marginalRelief = Math.max(0, slab - (taxable - RULES.rebateIncomeLimit));
  }
  const afterRelief = slab - rebate - marginalRelief;
  const surcharge = surchargeFor(taxable, afterRelief);
  const cess = (afterRelief + surcharge) * RULES.cess;
  return {
    taxableIncome: round(taxable),
    slabTax: round(slab),
    rebate: round(rebate),
    marginalRelief: round(marginalRelief),
    surcharge: round(surcharge),
    cess: round(cess),
    total: round(afterRelief + surcharge + cess),
  };
}

/** Projected tax for a year of salary, with the working shown line by line. */
export function salaryTax(input: SalaryTaxInput): SalaryTaxResult {
  const grossSalary = Math.max(0, input.grossSalary);
  const employerNps = Math.max(0, input.employerNps ?? 0);
  const exemptReimbursements = Math.max(0, input.exemptReimbursements ?? 0);
  const otherIncome = Math.max(0, input.otherIncome ?? 0);
  const standardDeduction = Math.min(RULES.standardDeduction, grossSalary);
  const taxable = Math.max(
    0,
    grossSalary - exemptReimbursements - standardDeduction - employerNps + otherIncome,
  );
  const b = taxOnIncome(taxable);

  const working: WorkingLine[] = [{ key: "salary", label: "Salary for the year", amount: round(grossSalary) }];
  if (exemptReimbursements)
    working.push({ key: "bills", label: "Less: tax-free allowances (SmartPerks)", amount: -round(exemptReimbursements) });
  working.push({ key: "std", label: "Less: standard deduction", amount: -round(standardDeduction) });
  if (employerNps) working.push({ key: "nps", label: "Less: employer NPS", amount: -round(employerNps) });
  if (otherIncome) working.push({ key: "other", label: "Add: other income", amount: round(otherIncome) });
  working.push({ key: "taxable", label: "Taxable income", amount: b.taxableIncome });
  working.push({ key: "slab", label: "Tax by slab", amount: b.slabTax });
  if (b.rebate)
    working.push({ key: "rebate", label: "Less: rebate", amount: -b.rebate, note: "Taxable income is ₹12 lakh or less" });
  if (b.marginalRelief)
    working.push({
      key: "relief",
      label: "Less: marginal relief",
      amount: -b.marginalRelief,
      note: "Tax can't be more than income above ₹12 lakh",
    });
  if (b.surcharge) working.push({ key: "surcharge", label: "Add: surcharge", amount: b.surcharge });
  if (b.cess) working.push({ key: "cess", label: "Add: 4% health and education cess", amount: b.cess });
  working.push({ key: "total", label: "Tax for the year", amount: b.total });

  return {
    ...b,
    grossSalary: round(grossSalary),
    standardDeduction,
    employerNps: round(employerNps),
    exemptReimbursements: round(exemptReimbursements),
    otherIncome: round(otherIncome),
    monthlyTax: round(b.total / 12),
    working,
  };
}

export type TdsStatus = "ok" | "wrongly-cut" | "too-high" | "too-low";

export type TdsCheck = {
  status: TdsStatus;
  expectedMonthly: number;
  actualMonthly: number;
  difference: number; // actual minus expected
};

/**
 * Compares the tax (TDS) cut on a payslip with the engine's expected monthly tax.
 * Small gaps are fine: employers spread tax unevenly across the year.
 */
export function checkTds(annualTax: number, monthlyTdsCut: number, extraThisMonth = 0, spreadTax = annualTax): TdsCheck {
  // In a bonus month the bonus's extra tax is cut that month, on top of the usual monthly share.
  const expectedMonthly = round(spreadTax / 12 + extraThisMonth);
  const actualMonthly = round(monthlyTdsCut);
  const difference = actualMonthly - expectedMonthly;
  const tolerance = Math.max(200, expectedMonthly * 0.1);
  let status: TdsStatus = "ok";
  if (annualTax === 0 && actualMonthly > 0) status = "wrongly-cut";
  else if (difference > tolerance) status = "too-high";
  else if (difference < -tolerance) status = "too-low";
  return { status, expectedMonthly, actualMonthly, difference };
}

/** Smallest employer NPS that brings taxable income down to ₹12L, so tax is nil. */
export function minNpsForZeroTax(input: SalaryTaxInput): number {
  const taxableWithoutNps =
    input.grossSalary -
    (input.exemptReimbursements ?? 0) -
    Math.min(RULES.standardDeduction, input.grossSalary) +
    (input.otherIncome ?? 0);
  return Math.max(0, round(taxableWithoutNps - RULES.rebateIncomeLimit));
}

/** A typical yearly ceiling for SmartPerks spending on meals, fuel and phone, used in the demo. */
export const SMARTPERKS_TYPICAL_MAX = 1_20_000;

export type PerksOption = { amount: number; monthly: number; tax: number; taxSaved: number };

/**
 * SmartPerks: SalarySe pays part of salary as tax-free allowances when the employee spends
 * by UPI on fuel, meals or phone. Returns the smallest amount that brings tax to ₹0
 * (or as close as a typical ceiling allows), or null when tax is already ₹0.
 */
export function perksOption(input: SalaryTaxInput, max = SMARTPERKS_TYPICAL_MAX): PerksOption | null {
  const base = salaryTax(input);
  if (base.total === 0) return null;
  const amount = Math.min(minNpsForZeroTax(input), max);
  const tax = salaryTax({ ...input, exemptReimbursements: (input.exemptReimbursements ?? 0) + amount }).total;
  return { amount, monthly: round(amount / 12), tax, taxSaved: base.total - tax };
}

/** Most an employer can put in NPS for tax benefit: 14% of basic, within the ₹7.5L retirement cap. */
export function maxEmployerNps(annualBasic: number, employerPf = 0): number {
  return Math.max(0, round(Math.min(annualBasic * RULES.employerNpsRate, RULES.retirementCap - employerPf)));
}

export type NpsOption = {
  employerNps: number;
  tax: number;
  taxSaved: number;
  /** Change in cash paid out each month (salary moved to NPS minus tax saved). Negative means less cash. */
  monthlyCashChange: number;
  monthlyToNps: number;
};

export type NpsCheck = {
  withoutNps: SalaryTaxResult;
  maxAllowed: number;
  /** Smallest NPS that makes tax nil, if that fits within the allowed maximum. */
  zeroTax: NpsOption | null;
  max: NpsOption;
};

/**
 * Salary structure check: what employer NPS would do to tax and monthly cash.
 * Salary is moved from special allowance into NPS, so total pay stays the same.
 */
export function npsCheck(input: SalaryTaxInput & { annualBasic: number; employerPf?: number; existingEmployerNps?: number }): NpsCheck {
  const { existingEmployerNps = 0, ...rest } = input;
  const base = { ...rest, employerNps: 0 };
  const withoutNps = salaryTax(base);
  // Employer NPS already on the slip uses up part of the 14%-of-basic room.
  const maxAllowed = Math.max(0, maxEmployerNps(input.annualBasic, input.employerPf) - existingEmployerNps);

  const option = (nps: number): NpsOption => {
    const tax = salaryTax({ ...base, employerNps: nps }).total;
    const taxSaved = withoutNps.total - tax;
    return {
      employerNps: nps,
      tax,
      taxSaved,
      monthlyCashChange: round((taxSaved - nps) / 12),
      monthlyToNps: round(nps / 12),
    };
  };

  const needed = minNpsForZeroTax(base);
  const zeroTax = withoutNps.total > 0 && needed <= maxAllowed ? option(needed) : null;
  return { withoutNps, maxAllowed, zeroTax, max: option(maxAllowed) };
}

export type RaiseImpact = {
  before: SalaryTaxResult;
  after: SalaryTaxResult;
  raise: number;
  extraTax: number;
  /** Raise left after the extra tax, for the year. */
  keptAfterTax: number;
  crossesZeroTaxLine: boolean;
  inMarginalReliefZone: boolean;
};

/** What a raise does to tax and take-home, flagging the ₹12.75L line and the marginal relief zone. */
export function raiseImpact(currentGross: number, newGross: number, extras: Omit<SalaryTaxInput, "grossSalary"> = {}): RaiseImpact {
  const before = salaryTax({ ...extras, grossSalary: currentGross });
  const after = salaryTax({ ...extras, grossSalary: newGross });
  const raise = round(newGross - currentGross);
  const extraTax = after.total - before.total;
  return {
    before,
    after,
    raise,
    extraTax,
    keptAfterTax: raise - extraTax,
    crossesZeroTaxLine: before.total === 0 && after.total > 0,
    inMarginalReliefZone: after.marginalRelief > 0,
  };
}

/** Highest gross salary at which marginal relief still applies (about ₹13.46L). */
export function marginalReliefEndGross(): number {
  // Within the 15% slab: 60,000 + 0.15x = x, where x is income above ₹12L.
  const x = RULES.rebateMax / (1 - 0.15);
  return Math.floor(RULES.rebateIncomeLimit + x + RULES.standardDeduction);
}
