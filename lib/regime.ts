// Old tax regime, 2026-27, and the old-versus-new comparison. Rules from the project's tax guide
// (India_Salary_Tax_Guide_FY2026-27.md): old slabs, ₹50,000 standard deduction, rebate up to ₹5 lakh
// taxable, surcharge up to 37%, 4% cess. For salaried people under 60. Estimates; a CA should confirm.
import type { Persona } from "./personas";
import { salaryTax, type TaxBreakdown } from "./tax";

export const OLD_RULES = {
  standardDeduction: 50_000,
  slabs: [
    [2_50_000, 0],
    [5_00_000, 0.05],
    [10_00_000, 0.2],
    [Infinity, 0.3],
  ] as const,
  rebateIncomeLimit: 5_00_000, // tax is nil at or below this taxable income (no marginal relief in the old regime)
  rebateMax: 12_500,
  surcharge: [
    [50_00_000, 0.1],
    [1_00_00_000, 0.15],
    [2_00_00_000, 0.25],
    [5_00_00_000, 0.37],
  ] as const,
  cess: 0.04,
  cap80C: 1_50_000, // PF, PPF, ELSS, life insurance, tuition, home-loan principal
  capOwnNps: 50_000, // 80CCD(1B), on top of 80C
  capHealth: 25_000, // 80D for you, your spouse and children (under 60)
  capHealthParents: 25_000, // on top, for parents under 60
  capHealthSenior: 50_000, // the parents' limit when one is 60 or older
  capHomeLoan: 2_00_000, // interest on a self-occupied home
  capProfessionalTax: 2_500,
  hraMetroShare: 0.5, // Delhi, Mumbai, Kolkata, Chennai and, from 1 April 2026, Bengaluru, Hyderabad, Pune, Ahmedabad
  hraOtherShare: 0.4,
} as const;

const round = (n: number) => Math.round(n);

function slabTax(taxable: number): number {
  let tax = 0;
  let lower = 0;
  for (const [upper, rate] of OLD_RULES.slabs) {
    if (taxable <= lower) break;
    tax += (Math.min(taxable, upper) - lower) * rate;
    lower = upper;
  }
  return tax;
}

const surchargeRate = (taxable: number) => OLD_RULES.surcharge.reduce((r, [above, rate]) => (taxable > above ? rate : r), 0 as number);

/** Old-regime tax on a taxable income: slabs, the ₹5 lakh rebate, surcharge with marginal relief, and cess. */
export function oldTaxOnIncome(taxableIncome: number): TaxBreakdown {
  const taxable = Math.max(0, taxableIncome);
  const slab = slabTax(taxable);
  const rebate = taxable <= OLD_RULES.rebateIncomeLimit ? Math.min(slab, OLD_RULES.rebateMax) : 0;
  const base = slab - rebate;
  let surcharge = 0;
  const rate = surchargeRate(taxable);
  if (rate) {
    const threshold = [...OLD_RULES.surcharge].reverse().find(([above]) => taxable > above)![0];
    const atThreshold = slabTax(threshold) * (1 + surchargeRate(threshold));
    surcharge = Math.max(0, Math.min(base * rate, atThreshold + (taxable - threshold) - base));
  }
  const cess = (base + surcharge) * OLD_RULES.cess;
  return {
    taxableIncome: round(taxable),
    slabTax: round(slab),
    rebate: round(rebate),
    marginalRelief: 0,
    surcharge: round(surcharge),
    cess: round(cess),
    total: round(base + surcharge + cess),
  };
}

export type OldRegimeInput = {
  grossSalary: number;
  /** Basic pay plus DA for the year: HRA and its limits are worked out on this. */
  basicDa: number;
  hraReceived: number;
  professionalTax: number;
  /** Employee PF for the year (counts towards 80C). */
  employeePf: number;
  rentPaid?: number;
  metro?: boolean;
  /** 80C savings besides PF: PPF, ELSS, life insurance, tuition, home-loan principal. */
  other80C?: number;
  ownNps?: number;
  health?: number;
  /** Parents' health insurance, and whether a parent is 60 or older. */
  healthParents?: number;
  parents60?: boolean;
  homeLoanInterest?: number;
};

type Words = { en: string; hi: string };
export type OldLine = { label: Words; amount: number };
export type OldRegimeResult = TaxBreakdown & { deductions: number; hraExempt: number; lines: OldLine[] };

/** HRA that isn't taxed: the least of HRA received, rent above 10% of basic + DA, and 50% (metro) or 40% of basic + DA. */
export function hraExemption(hraReceived: number, rentPaid: number, basicDa: number, metro: boolean): number {
  const share = metro ? OLD_RULES.hraMetroShare : OLD_RULES.hraOtherShare;
  return round(Math.max(0, Math.min(hraReceived, rentPaid - 0.1 * basicDa, share * basicDa)));
}

/** Old-regime tax for a year of salary, with each deduction capped by its limit. */
export function oldRegimeTax(i: OldRegimeInput): OldRegimeResult {
  const gross = Math.max(0, i.grossSalary);
  const hra = hraExemption(i.hraReceived, i.rentPaid ?? 0, i.basicDa, i.metro ?? false);
  const std = Math.min(OLD_RULES.standardDeduction, gross);
  const pt = Math.min(OLD_RULES.capProfessionalTax, Math.max(0, i.professionalTax));
  const c80 = Math.min(OLD_RULES.cap80C, Math.max(0, i.employeePf) + Math.max(0, i.other80C ?? 0));
  const nps = Math.min(OLD_RULES.capOwnNps, Math.max(0, i.ownNps ?? 0));
  const health =
    Math.min(OLD_RULES.capHealth, Math.max(0, i.health ?? 0)) +
    Math.min(i.parents60 ? OLD_RULES.capHealthSenior : OLD_RULES.capHealthParents, Math.max(0, i.healthParents ?? 0));
  const loan = Math.min(OLD_RULES.capHomeLoan, Math.max(0, i.homeLoanInterest ?? 0));
  const deductions = hra + std + pt + c80 + nps + health + loan;
  const b = oldTaxOnIncome(gross - deductions);
  const less = (en: string, hi: string, amount: number): OldLine[] => (amount ? [{ label: { en, hi }, amount: -round(amount) }] : []);
  const lines: OldLine[] = [
    { label: { en: "Salary for the year", hi: "साल की सैलरी" }, amount: round(gross) },
    ...less("Less: HRA for rent", "घटाएँ: किराए का HRA", hra),
    ...less("Less: standard deduction", "घटाएँ: स्टैंडर्ड डिडक्शन", std),
    ...less("Less: professional tax", "घटाएँ: प्रोफेशनल टैक्स", pt),
    ...less("Less: 80C (PF and savings)", "घटाएँ: 80C (PF और बचत)", c80),
    ...less("Less: your own NPS", "घटाएँ: आपका अपना NPS", nps),
    ...less("Less: health insurance", "घटाएँ: स्वास्थ्य बीमा", health),
    ...less("Less: home-loan interest", "घटाएँ: होम लोन का ब्याज", loan),
    { label: { en: "Taxable income", hi: "टैक्स योग्य आय" }, amount: b.taxableIncome },
    { label: { en: "Tax by slab", hi: "स्लैब से टैक्स" }, amount: b.slabTax },
    ...less("Less: rebate", "घटाएँ: छूट", b.rebate),
    ...(b.surcharge ? [{ label: { en: "Add: Surcharge", hi: "जोड़ें: सरचार्ज" }, amount: b.surcharge }] : []),
    ...(b.cess ? [{ label: { en: "Add: 4% cess", hi: "जोड़ें: 4% सेस" }, amount: b.cess }] : []),
    { label: { en: "Tax for the year", hi: "साल का टैक्स" }, amount: b.total },
  ];
  return { ...b, deductions: round(deductions), hraExempt: hra, lines };
}

/**
 * Total old-regime deductions (standard deduction included) at which the old regime's tax falls to
 * the new regime's tax on the same salary. Above this, the old regime wins.
 */
export function breakEvenDeductions(grossSalary: number, newTax: number): number {
  if (oldTaxOnIncome(grossSalary).total <= newTax) return 0;
  let lo = 0;
  let hi = grossSalary;
  for (let k = 0; k < 40; k++) {
    const mid = (lo + hi) / 2;
    if (oldTaxOnIncome(grossSalary - mid).total <= newTax) hi = mid;
    else lo = mid;
  }
  return Math.ceil(hi / 1_000) * 1_000;
}

/** What the person tells AprilSe that the payslip can't show. All yearly, except rent. */
export type RegimeAnswers = {
  rentMonthly: number;
  metro: boolean;
  other80C: number;
  ownNps: number;
  health: number;
  healthParents: number;
  parents60: boolean;
  homeLoanInterest: number;
};
export const NO_ANSWERS: RegimeAnswers = { rentMonthly: 0, metro: false, other80C: 0, ownNps: 0, health: 0, healthParents: 0, parents60: false, homeLoanInterest: 0 };

export type RegimeComparison = {
  salary: number;
  newTax: number;
  old: OldRegimeResult;
  /** Which regime costs less on these numbers. */
  better: "new" | "old" | "same";
  saving: number;
  /** Old-regime deductions needed to win, and how far the person's deductions are from it. */
  breakEven: number;
  shortBy: number;
  /** Known from the payslip alone: standard deduction, professional tax and employee PF. */
  fromPayslip: number;
};

/** The payslip's yearly figures the old regime needs. */
export function regimeInputs(p: Persona): Omit<OldRegimeInput, keyof RegimeAnswers | "rentPaid"> {
  const monthly = (key: string) => [...p.earnings, ...p.deductions].filter((l) => l.key === key).reduce((t, l) => t + Math.max(0, l.amount), 0);
  const basicMonthly = monthly("basic") + monthly("da");
  // Monthly lines become yearly the same way basic pay does (one-off pay is counted once, not twelve times).
  const perYear = basicMonthly > 0 ? p.annualBasic / basicMonthly : 12;
  return {
    grossSalary: p.annualGross,
    basicDa: p.annualBasic,
    hraReceived: round(monthly("hra") * perYear),
    professionalTax: monthly("pt") * 12,
    employeePf: monthly("pf") * 12,
  };
}

/** Old versus new for this payslip, with what the person has told AprilSe (or nothing yet). */
export function compareRegimes(p: Persona, a: RegimeAnswers = NO_ANSWERS): RegimeComparison {
  const base = regimeInputs(p);
  const newTax = salaryTax({ grossSalary: p.annualGross }).total;
  const old = oldRegimeTax({ ...base, rentPaid: a.rentMonthly * 12, metro: a.metro, other80C: a.other80C, ownNps: a.ownNps, health: a.health, healthParents: a.healthParents, parents60: a.parents60, homeLoanInterest: a.homeLoanInterest });
  const fromPayslip = oldRegimeTax(base).deductions;
  const breakEven = breakEvenDeductions(p.annualGross, newTax);
  const better = old.total < newTax ? "old" : old.total > newTax ? "new" : "same";
  return {
    salary: p.annualGross,
    newTax,
    old,
    better,
    saving: Math.abs(newTax - old.total),
    breakEven,
    shortBy: Math.max(0, breakEven - old.deductions),
    fromPayslip,
  };
}
