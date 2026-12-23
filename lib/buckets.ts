// Allowance buckets: what part of the salary could be spent tax-free through SmartPerks each month,
// made from the uploaded payslip. Spends are made up in this demo (Phase 2 needs SalarySe's payment data).
import { earningKind, type Perk } from "./allowances";
import { rupees } from "./format";
import type { PayslipRead } from "./payslip";
import { regularEarnings, type Persona } from "./personas";
import { MEALS_MAX, perkLines, perksFor } from "./smartperks";
import { salaryTax } from "./tax";
import { monthsSoFar } from "./year";

type Words = { en: string; hi: string };
export type BucketKey = "fuel" | "phone" | "meals";
export type Bucket = { key: BucketKey; label: Words; monthly: number; fromSlip: boolean };

export type BucketPlan =
  | { kind: "none"; why: "zero-tax" | "no-room" }
  | {
      /** slip: from allowances on the payslip; suggested: from the special allowance; raise: suggested for the raise. */
      kind: "slip" | "suggested" | "raise";
      buckets: Bucket[];
      monthly: number;
      /** The yearly salary the buckets are for, and tax on it without and with them used in full. */
      salary: number;
      taxBefore: number;
      taxAfter: number;
      /** When a raise starts, for kind "raise". */
      from?: string;
    };

const SLIP_LABEL: Record<BucketKey, Words> = {
  fuel: { en: "Fuel", hi: "ईंधन" },
  phone: { en: "Phone", hi: "फ़ोन" },
  meals: { en: "Meals", hi: "खाना" },
};
const SUGGESTED_LABEL: Record<BucketKey, Words> = {
  phone: { en: "Phone and internet", hi: "फ़ोन और इंटरनेट" },
  fuel: { en: "Fuel and travel", hi: "ईंधन और सफ़र" },
  meals: { en: "Meals", hi: "खाना" },
};
/** Suggested buckets fill in this order; internet shares the phone bucket. AprilSe's assumption, not SalarySe's defaults. */
const FILL_ORDER: [BucketKey, Perk[]][] = [["phone", ["phone", "internet"]], ["fuel", ["fuel"]], ["meals", ["meals"]]];

const sum = (bs: Bucket[]) => bs.reduce((t, b) => t + b.monthly, 0);

/** Categories already paid back tax-free on the payslip (a fuel or phone reimbursement): nothing to add there. */
function reimbursed(p: Persona): Set<BucketKey> {
  const out = new Set<BucketKey>();
  for (const e of p.earnings.filter((x) => x.taxFree)) {
    const l = e.label.toLowerCase();
    if (e.key === "fuel" || /fuel|petrol|conveyance|travel|car/.test(l)) out.add("fuel");
    else if (e.key === "phone" || /phone|mobile|internet|broadband/.test(l)) out.add("phone");
    else if (/meal|food|canteen/.test(l)) out.add("meals");
  }
  return out;
}

function plan(p: Persona, g: number, have: Bucket[]) {
  // The same categories and amounts as For you, added until SmartPerks has done all it can for the tax.
  const lines = perkLines(p, g).filter((l) => !l.onSlip);
  let need = Math.ceil((perksFor(p, g)?.amount ?? 0) / 12) - sum(have);
  const buckets = [...have];
  for (const [key, perks] of FILL_ORDER) {
    const monthly = lines.filter((l) => perks.includes(l.perk)).reduce((t, l) => t + l.monthly, 0);
    if (need <= 0) break;
    if (!monthly || reimbursed(p).has(key)) continue;
    const i = buckets.findIndex((b) => b.key === key);
    if (i >= 0) buckets[i] = { ...buckets[i], label: SUGGESTED_LABEL[key], monthly: buckets[i].monthly + monthly };
    else buckets.push({ key, label: SUGGESTED_LABEL[key], monthly, fromSlip: false });
    need -= monthly;
  }
  if (!buckets.length) return null;
  const monthly = sum(buckets);
  return {
    buckets,
    monthly,
    salary: g,
    taxBefore: salaryTax({ grossSalary: g }).total,
    taxAfter: salaryTax({ grossSalary: g, exemptReimbursements: monthly * 12 }).total,
  };
}

/** The allowance buckets for this payslip. */
export function bucketsFor(p: Persona): BucketPlan {
  if (salaryTax({ grossSalary: p.annualGross }).total === 0) {
    // Nothing to save today; a raise on the slip may change that.
    const later = p.raise && plan(p, p.raise.newAnnualGross, []);
    return later ? { kind: "raise", ...later, from: p.raise!.from } : { kind: "none", why: "zero-tax" };
  }
  const have: Bucket[] = (p.unclaimedAllowances ?? []).map((a) => {
    const key: BucketKey = a.label === "Fuel" ? "fuel" : "phone";
    return { key, label: SLIP_LABEL[key], monthly: a.monthly, fromSlip: true };
  });
  // A meal allowance on the payslip is a bucket too, up to what the tax rules allow.
  const meals = regularEarnings(p).filter((e) => earningKind(e.label)?.perk === "meals").reduce((t, e) => t + e.amount, 0);
  if (meals > 0) have.push({ key: "meals", label: SLIP_LABEL.meals, monthly: Math.min(Math.round(meals), MEALS_MAX), fromSlip: true });
  const now = plan(p, p.annualGross, have);
  return now ? { kind: have.length ? "slip" : "suggested", ...now } : { kind: "none", why: "no-room" };
}

/** Fuel and phone allowance paid as taxable salary in the months uploaded for this person this tax year. */
export function allowanceSoFar(slips: PayslipRead[], active: PayslipRead): { months: number; amount: number } | null {
  const months = monthsSoFar(slips, active);
  const amount = months.reduce((t, s) => t + s.earnings.filter((e) => e.key === "fuel" || e.key === "phone").reduce((u, e) => u + e.amount, 0), 0);
  return months.length >= 2 && amount > 0 ? { months: months.length, amount } : null;
}

export type Spent = Partial<Record<BucketKey, number>>;

/** Made-up spends for the demo, so the buckets look part-used. */
export function demoSpent(buckets: Bucket[]): Spent {
  const out: Spent = {};
  for (const b of buckets)
    out[b.key] =
      b.key === "phone"
        ? Math.min(799, Math.round(b.monthly * 0.6))
        : b.key === "fuel"
          ? Math.round((b.monthly * 0.75) / 50) * 50
          : Math.round((b.monthly * 0.4) / 10) * 10;
  return out;
}

/** Tax-free money left in each bucket this month, and in all of them. */
export function leftIn(buckets: Bucket[], spent: Spent): { each: Record<string, number>; total: number } {
  const each: Record<string, number> = {};
  for (const b of buckets) each[b.key] = Math.max(0, b.monthly - (spent[b.key] ?? 0));
  return { each, total: Object.values(each).reduce((t, n) => t + n, 0) };
}

/** Payments to try in the demo (SalarySe's own examples: IndianOil, Airtel, Swiggy). */
export const DEMO_PAYMENTS: { key: BucketKey; amount: number; shop: string }[] = [
  { key: "fuel", amount: 800, shop: "IndianOil" },
  { key: "phone", amount: 299, shop: "Airtel" },
  { key: "meals", amount: 340, shop: "Swiggy" },
];

/** The nudge after a payment: which bucket it counts against, what's left, or how much went over the limit. */
export function pay(
  buckets: Bucket[],
  spent: Spent,
  payment: { key: BucketKey; amount: number; shop: string },
): { spent: Spent; tone: "ok" | "over" | "none"; title: Words; body: Words } {
  const { key, amount, shop } = payment;
  const title = { en: `Paid ${rupees(amount)} at ${shop}`, hi: `${shop} पर ${rupees(amount)} का भुगतान` };
  const b = buckets.find((x) => x.key === key);
  if (!b)
    return {
      spent,
      tone: "none",
      title,
      body: {
        en: `${SLIP_LABEL[key].en} isn't one of your buckets, so this spend is taxed as usual. HR can tell you whether SmartPerks could cover it.`,
        hi: `${SLIP_LABEL[key].hi} आपकी बकेट में नहीं है, इसलिए इस खर्च पर हमेशा की तरह टैक्स लगेगा। HR बता सकता है कि SmartPerks इसे शामिल कर सकता है या नहीं।`,
      },
    };
  const before = spent[key] ?? 0;
  const after = before + amount;
  const next = { ...spent, [key]: after };
  const over = Math.max(0, after - b.monthly) - Math.max(0, before - b.monthly);
  if (over === 0)
    return {
      spent: next,
      tone: "ok",
      title,
      body: {
        en: `Counted as ${b.label.en}: ${rupees(b.monthly - after)} left tax-free this month.`,
        hi: `${b.label.hi} में गिना गया: इस महीने ${rupees(b.monthly - after)} टैक्स-फ़्री बचे हैं।`,
      },
    };
  return {
    spent: next,
    tone: "over",
    title,
    body:
      over === amount
        ? {
            en: `Your ${b.label.en} bucket was already used up, so all ${rupees(amount)} is taxed as salary.`,
            hi: `आपकी ${b.label.hi} बकेट पहले ही पूरी हो चुकी थी, इसलिए पूरे ${rupees(amount)} पर सैलरी की तरह टैक्स लगेगा।`,
          }
        : {
            en: `${rupees(over)} of it went over your ${b.label.en} limit of ${rupees(b.monthly)}. That part is taxed as salary.`,
            hi: `इसमें से ${rupees(over)} आपकी ${b.label.hi} सीमा ${rupees(b.monthly)} से ऊपर गया। उस हिस्से पर सैलरी की तरह टैक्स लगेगा।`,
          },
  };
}
