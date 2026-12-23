// How much of this person's pay SmartPerks could make tax-free: the one place that decides it, so Home, Save,
// the buckets, the chat and the CA brief all show the same saving.
import { earningKind, type Perk } from "./allowances";
import { hasPurpose } from "./found";
import { regularEarnings, type PayLine, type Persona } from "./personas";
import { perksOption, type PerksOption } from "./tax";

/** The most meals can be tax-free in a month: ₹200 a meal, two meals a working day, 22 days (Rule 15, 2026). */
export const MEALS_MAX = 200 * 2 * 22;
/** The most that can be tax-free a month: fuel for your own car used partly for work (up to 1.6 litre), and meals. */
export const PERK_MAX: Partial<Record<Perk, number>> = { fuel: 5_000, meals: MEALS_MAX };
/** Suggested amounts when the employer adds a category. Meals start at ₹100 a working day and grow when more is needed. */
export const SUGGESTED = { meals: 2_200, phone: 1_000, internet: 1_000, fuel: 2_000 } as const;
type Suggested = keyof typeof SUGGESTED;

/** The SmartPerks category a pay line can move to, if any. */
export function perkOf(e: Pick<PayLine, "key" | "label">): Perk | null {
  const k = earningKind(e.label);
  if (k?.perk) return k.perk;
  return e.key === "fuel" ? "fuel" : e.key === "phone" ? "phone" : null;
}

/**
 * Monthly pay an employer could restructure, at salary g: the special allowance, and other pay that isn't a
 * SmartPerks category already and has no purpose of its own (a uniform or pet-care allowance has its own bucket).
 */
export function flexibleAt(p: Persona, g: number): number {
  const now = regularEarnings(p)
    .filter((e) => e.key === "special" || (e.key === "other" && !perkOf(e) && !hasPurpose(e)))
    .reduce((t, e) => t + e.amount, 0);
  return p.annualGross ? Math.floor((now * g) / p.annualGross) : 0;
}

export type PerkLine = {
  perk: Perk;
  monthly: number;
  /** On the payslip already; otherwise a suggestion taken from the special allowance. */
  onSlip: boolean;
  /** What the payslip pays (more than `monthly` when the tax rules cap it), and its names there. */
  paid: number;
  labels: string[];
};

/** Every SmartPerks category for this payslip at salary g: its own allowances first, then what the special allowance has room for. */
export function perkLines(p: Persona, g: number): PerkLine[] {
  const lines: PerkLine[] = [];
  for (const e of regularEarnings(p)) {
    const perk = perkOf(e);
    if (!perk) continue;
    const had = lines.find((l) => l.perk === perk);
    if (had) {
      had.paid += e.amount;
      had.labels.push(e.label);
    } else lines.push({ perk, monthly: 0, onSlip: true, paid: e.amount, labels: [e.label] });
  }
  for (const l of lines) l.monthly = Math.min(Math.round(l.paid), PERK_MAX[l.perk] ?? Infinity);

  // Paid back tax-free already, or on the payslip: nothing to suggest.
  const have = new Set([...lines.map((l) => l.perk), ...p.earnings.filter((e) => e.taxFree).map(perkOf)]);
  let room = flexibleAt(p, g);
  for (const perk of ["meals", "phone", "internet", "fuel"] as Suggested[]) {
    const monthly = Math.min(SUGGESTED[perk], room);
    if (have.has(perk) || monthly < 500) continue;
    room -= monthly;
    lines.push({ perk, monthly, onSlip: false, paid: 0, labels: [] });
  }
  // Meals take more of the special allowance when that is what it takes to reach ₹0 tax, or SmartPerks' usual ceiling.
  const meals = lines.find((l) => l.perk === "meals" && !l.onSlip);
  const target = Math.ceil((perksOption({ grossSalary: g })?.amount ?? 0) / 12);
  const more = Math.min(target - lines.reduce((t, l) => t + l.monthly, 0), room, MEALS_MAX - (meals?.monthly ?? MEALS_MAX));
  if (meals && more > 0) meals.monthly += Math.min(Math.ceil(more / 50) * 50, room, MEALS_MAX - meals.monthly);
  return lines;
}

/** SmartPerks for this person at salary g: the least that brings tax to ₹0, or all their pay has room for. Null when it saves nothing. */
export function perksFor(p: Persona, g: number): PerksOption | null {
  const room = perkLines(p, g).reduce((t, l) => t + l.monthly, 0) * 12;
  return room > 0 ? perksOption({ grossSalary: g }, room) : null;
}

