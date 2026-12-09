// "For you": SalarySe's products matched to the uploaded payslip, one card per benefit, with every number
// from the payslip or the tax engine. Product facts are from salaryse.com (December 2026).
import { monthlyPay } from "./payday";
import type { Persona } from "./personas";
import { maxEmployerNps, salaryTax } from "./tax";

type Words = { en: string; hi: string };

export type SaveKey = "fuel" | "phone" | "meals" | "internet" | "nps" | "device";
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

/** SalarySe FD rate, from salaryse.com. */
export const FD_RATE = 0.0815;
/** Suggested SmartPerks amounts when the employer adds a category: ₹100 a working day for meals, ₹1,000 for internet. */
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
  const earn = (key: string) => p.earnings.filter((e) => e.key === key).reduce((t, e) => t + Math.max(0, e.amount), 0);
  const fuel = earn("fuel");
  const phone = earn("phone");
  const flexible = earn("special") + earn("other");
  const basicMonthly = earn("basic") + earn("da");
  const save: SaveCard[] = [];

  const onSlip = (key: "fuel" | "phone", amount: number, title: Words, line: Words) =>
    save.push({ key, title, monthly: amount, onSlip: true, share: 1, from: line });
  if (fuel) onSlip("fuel", fuel, { en: "Fuel", hi: "ईंधन" }, { en: "all of Fuel Allowance", hi: "पूरा ईंधन भत्ता" });
  if (phone) onSlip("phone", phone, { en: "Phone", hi: "फ़ोन" }, { en: "all of Phone Allowance", hi: "पूरा फ़ोन भत्ता" });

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
      note: { en: "suggested amount", hi: "सुझाई गई रकम" },
    });
  };
  if (flexible > 0) {
    fromSpecial("meals", SUGGESTED.meals, { en: "Meals", hi: "खाना" });
    if (!phone) fromSpecial("phone", 1_000, { en: "Phone", hi: "फ़ोन" });
    fromSpecial("internet", SUGGESTED.internet, { en: "Internet", hi: "इंटरनेट" });
    if (!fuel) fromSpecial("fuel", 2_000, { en: "Fuel and travel", hi: "ईंधन और सफ़र" });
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
      from: already ? { en: "room left up to 14% of Basic", hi: "मूल वेतन के 14% तक बची जगह" } : { en: "14% of Basic", hi: "मूल वेतन का 14%" },
      note: { en: "locked till 60", hi: "60 साल तक लॉक" },
    });

  save.push({
    key: "device",
    title: { en: "Device", hi: "डिवाइस" },
    monthly: null,
    onSlip: false,
    share: 0.4,
    from: { en: "up to 40% more value, via payroll", hi: "पेरोल से, 40% तक ज़्यादा फ़ायदा" },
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
