// "For you": SalarySe's products matched to the uploaded payslip, one card per benefit, with every number
// from the payslip or the tax engine. Product facts are from salaryse.com (December 2026).
import { earningKind, type Perk } from "./allowances";
import { MEALS_MAX } from "./buckets";
import { monthlyPay } from "./payday";
import type { Persona } from "./personas";
import { maxEmployerNps, salaryTax } from "./tax";

type Words = { en: string; hi: string };

export type SaveKey = Perk | "nps" | "device";
export type SaveCard = {
  key: SaveKey;
  title: Words;
  /** Monthly amount that can go tax-free (null for device benefits, which have no fixed amount). */
  monthly: number | null;
  /** On the payslip already (switch on), or needs the employer to add it (ask HR). */
  onSlip: boolean;
  /** How much of its payslip line it uses, 0–1, and that line's name. */
  share: number;
  from: Words;
  /** A short note that matters for the decision (lock-in, a suggestion), if any. */
  note?: Words;
};

export type ForYou = {
  /** The salary the tax numbers are for: today's, or a raise on the slip when tax today is ₹0. */
  at: { salary: number; from: string | null };
  /** False when tax is ₹0 even after any raise: then there's no tax to save, and no save cards. */
  hasTax: boolean;
  /** Tax for the year at that salary, and with every card with an amount used. */
  taxNow: number;
  taxAfter: number;
  /** Total of the cards' monthly amounts, and its share of monthly pay. */
  monthly: number;
  share: number;
  save: SaveCard[];
  /** Tax saved a month, and about what it grows to in a SalarySe FD over a year at 8.15%. */
  fd: { monthly: number; yearEnd: number };
  /** Level UP card: the yearly spend that waives its fee, as a share of monthly take-home. */
  card: { waiverMonthly: number; shareOfTakeHome: number; fits: boolean };
};

/** The card is offered only when its fee-waiver spend is a modest share of take-home. */
export const CARD_MAX_SHARE = 0.35;

/** The order cards appear in, and their names. */
const PERK_ORDER: Perk[] = ["fuel", "phone", "internet", "meals", "medical", "fitness"];
const PERK_TITLE: Record<Perk, Words> = {
  fuel: { en: "Fuel", hi: "ईंधन" },
  phone: { en: "Phone", hi: "फ़ोन" },
  internet: { en: "Internet", hi: "इंटरनेट" },
  meals: { en: "Meals", hi: "खाना" },
  medical: { en: "Medical", hi: "चिकित्सा" },
  fitness: { en: "Fitness", hi: "फ़िटनेस" },
};

/** SalarySe FD rate, from salaryse.com. */
export const FD_RATE = 0.0815;
/** The most that can be tax-free a month: fuel for your own car used partly for work (up to 1.6 litre), and ₹200 a meal, twice a day (Rule 15, 2026). */
export const PERK_MAX: Partial<Record<Perk, number>> = { fuel: 5_000, meals: MEALS_MAX };
/** Suggested SmartPerks amounts when the employer adds a category: ₹100 a working day for meals (the limit is ₹200 a meal), ₹1,000 for internet. */
export const SUGGESTED = { meals: 2_200, internet: 1_000 } as const;
/** Level UP card: the yearly spend that waives its ₹500 + GST fee, from salaryse.com. */
export const CARD_WAIVER_YEARLY = 2_00_000;

/** About what saving `monthly` each month for a year comes to in an FD (simple interest per deposit). */
export function fdYearEnd(monthly: number, rate = FD_RATE): number {
  let total = 0;
  for (let k = 0; k < 12; k++) total += monthly * (1 + (rate * (12 - k)) / 12);
  return Math.round(total / 10) * 10;
}

const sum = (ns: number[]) => ns.reduce((t, n) => t + n, 0);

export function forYou(p: Persona): ForYou {
  // A normal month's taxed pay: one-off pay and tax-free reimbursements aside, at the full-month amount.
  const regular = p.earnings.filter((e) => !e.oneOff && !e.taxFree && e.amount > 0);
  const amt = (e: Persona["earnings"][number]) => Math.max(0, e.full ?? e.amount);
  const earn = (key: string) => regular.filter((e) => e.key === key).reduce((t, e) => t + amt(e), 0);
  // Regular (not one-off) lines that can move to a SmartPerks category, grouped by category.
  const perkOf = (e: Persona["earnings"][number]): Perk | null => {
    const k = earningKind(e.label);
    if (k?.perk) return k.perk;
    return e.key === "fuel" ? "fuel" : e.key === "phone" ? "phone" : null;
  };
  const onSlipBy = new Map<Perk, { amount: number; labels: string[] }>();
  for (const e of regular) {
    const perk = perkOf(e);
    if (!perk) continue;
    const had = onSlipBy.get(perk) ?? { amount: 0, labels: [] };
    onSlipBy.set(perk, { amount: had.amount + amt(e), labels: [...had.labels, e.label] });
  }
  // Paid as tax-free reimbursements already: nothing to move, and no need to suggest them again.
  const reimbursed = new Set(p.earnings.filter((e) => e.taxFree).map((e) => perkOf(e)).filter(Boolean));
  const fuel = onSlipBy.get("fuel")?.amount ?? 0;
  const phone = onSlipBy.get("phone")?.amount ?? 0;
  // The flexible part of pay that could be restructured: the special allowance and "other" lines that aren't perks already.
  const flexible = earn("special") + regular.filter((e) => e.key === "other" && !perkOf(e)).reduce((t, e) => t + amt(e), 0);
  const basicMonthly = earn("basic") + earn("da");
  const save: SaveCard[] = [];

  for (const perk of PERK_ORDER) {
    const line = onSlipBy.get(perk);
    if (!line) continue;
    const name = line.labels.length === 1 ? line.labels[0] : line.labels.join(" + ");
    const monthly = Math.min(line.amount, PERK_MAX[perk] ?? Infinity);
    const all = monthly === line.amount;
    save.push({
      key: perk,
      title: PERK_TITLE[perk],
      monthly,
      onSlip: true,
      share: monthly / line.amount,
      from: all ? { en: `All of ${name}`, hi: `पूरा ${name}` } : { en: `Part of ${name}`, hi: `${name} का हिस्सा` },
      ...(all ? {} : { note: { en: "The most the tax rules allow", hi: "टैक्स नियमों की सीमा तक" } }),
    });
  }

  // Categories the employer can add, carved out of the special allowance while it lasts.
  let room = flexible;
  const fromSpecial = (key: SaveKey, wanted: number, title: Words) => {
    const amount = Math.min(wanted, room);
    if (amount < 500) return;
    room -= amount;
    const pct = Math.round((amount / flexible) * 1000) / 10;
    save.push({
      key,
      title,
      monthly: amount,
      onSlip: false,
      share: amount / flexible,
      from: { en: `${pct}% of Special Allowance`, hi: `विशेष भत्ते का ${pct}%` },
      note: { en: "Suggested amount", hi: "सुझाई गई रकम" },
    });
  };
  if (flexible > 0) {
    if (!onSlipBy.has("meals") && !reimbursed.has("meals")) fromSpecial("meals", SUGGESTED.meals, PERK_TITLE.meals);
    if (!phone && !reimbursed.has("phone")) fromSpecial("phone", 1_000, PERK_TITLE.phone);
    if (!onSlipBy.has("internet") && !reimbursed.has("internet")) fromSpecial("internet", SUGGESTED.internet, PERK_TITLE.internet);
    if (!fuel && !reimbursed.has("fuel")) fromSpecial("fuel", 2_000, { en: "Fuel and travel", hi: "ईंधन और सफ़र" });
  }

  // Employer NPS: room left up to 14% of basic, after any employer NPS already paid.
  const already = p.slip.employerNps ?? 0;
  const npsRoom = Math.max(0, Math.round(maxEmployerNps(basicMonthly * 12, Math.round(basicMonthly * 12 * 0.12)) / 12) - already);
  if (npsRoom >= 500)
    save.push({
      key: "nps",
      title: { en: "Employer NPS", hi: "कंपनी NPS" },
      monthly: npsRoom,
      onSlip: false,
      share: basicMonthly ? npsRoom / basicMonthly : 0,
      from: already ? { en: "Room left up to 14% of Basic", hi: "मूल वेतन के 14% तक बची जगह" } : { en: "14% of Basic", hi: "मूल वेतन का 14%" },
      note: { en: "Locked for 15 years or till 60", hi: "15 साल या 60 की उम्र तक लॉक" },
    });

  save.push({
    key: "device",
    title: { en: "Device", hi: "डिवाइस" },
    monthly: null,
    onSlip: false,
    share: 0.4,
    from: { en: "Up to 40% more value, via payroll", hi: "पेरोल से, 40% तक ज़्यादा फ़ायदा" },
  });

  const perks = sum(save.filter((c) => c.key !== "nps" && c.monthly).map((c) => c.monthly!));
  const nps = save.find((c) => c.key === "nps")?.monthly ?? 0;
  const today = salaryTax({ grossSalary: p.annualGross }).total;
  const g = today === 0 && p.raise ? p.raise.newAnnualGross : p.annualGross;
  const taxNow = salaryTax({ grossSalary: g }).total;
  const taxAfter = salaryTax({ grossSalary: g, exemptReimbursements: perks * 12, employerNps: nps * 12 }).total;
  const monthly = perks + nps;
  const gross = p.annualGross / 12;
  const saved = Math.round((taxNow - taxAfter) / 12);
  const takeHome = monthlyPay(p, p.annualGross).takeHome;
  const waiver = CARD_WAIVER_YEARLY / 12;
  return {
    at: { salary: g, from: g === p.annualGross ? null : p.raise!.from },
    hasTax: taxNow > 0,
    taxNow,
    taxAfter,
    monthly,
    share: gross ? monthly / gross : 0,
    save,
    fd: { monthly: saved, yearEnd: saved ? fdYearEnd(saved) : 0 },
    card: { waiverMonthly: Math.round(waiver), shareOfTakeHome: takeHome ? waiver / takeHome : 1, fits: takeHome > 0 && waiver / takeHome <= CARD_MAX_SHARE },
  };
}

/** Tax and savings when only the picked cards are used: drives the For you ring, bars and FD line as the person picks. */
export function taxWith(p: Persona, f: ForYou, keys: Iterable<SaveKey>) {
  const picked = new Set(keys);
  const chosen = f.save.filter((c) => picked.has(c.key) && c.monthly);
  const perks = sum(chosen.filter((c) => c.key !== "nps").map((c) => c.monthly!));
  const nps = chosen.find((c) => c.key === "nps")?.monthly ?? 0;
  const taxAfter = salaryTax({ grossSalary: f.at.salary, exemptReimbursements: perks * 12, employerNps: nps * 12 }).total;
  const savedYear = Math.max(0, f.taxNow - taxAfter);
  const savedMonth = Math.round(savedYear / 12);
  return { monthly: perks + nps, taxAfter, savedYear, savedMonth, fdYearEnd: savedMonth ? fdYearEnd(savedMonth) : 0 };
}

/** Month-by-month FD balance for a monthly deposit, for the growth line (12 points). */
export function fdPath(monthly: number, rate = FD_RATE): number[] {
  const out: number[] = [];
  for (let m = 1; m <= 12; m++) {
    let total = 0;
    for (let k = 0; k < m; k++) total += monthly * (1 + (rate * (m - k)) / 12);
    out.push(Math.round(total));
  }
  return out;
}
