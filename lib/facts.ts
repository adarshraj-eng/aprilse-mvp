// The facts the AI is allowed to use: the person's payslip and the rules engine's results.
// The AI explains these numbers; it never works out tax itself. A reply that quotes a
// rupee amount not found here (or in the user's question) is rejected.
import { lakhs, rupees } from "./format";
import { annualBills, monthlyPay, paydaySummary, annualBasicAt } from "./payday";
import type { Persona } from "./personas";
import { RULES, ZERO_TAX_GROSS, marginalReliefEndGross, npsCheck, perksOption, raiseImpact, salaryTax, type NpsCheck } from "./tax";

const STATUS_WORDS = {
  ok: "looks right",
  "wrongly-cut": "tax was cut although none is owed",
  "too-high": "more tax cut than needed",
  "too-low": "less tax cut than needed",
} as const;

function npsLines(c: NpsCheck, monthlyBefore: (nps: number) => number, label: string): string[] {
  const out: string[] = [];
  if (c.withoutNps.total === 0) {
    out.push(`${label}: tax is already ₹0, so employer NPS would not save tax.`);
    return out;
  }
  out.push(`${label}: employer NPS allowed up to ${rupees(c.maxAllowed)} a year (14% of basic).`);
  for (const [name, o] of [
    ["Smallest NPS for ₹0 tax", c.zeroTax],
    ["Most NPS allowed", c.max],
  ] as const) {
    if (!o) continue;
    out.push(
      `${label}, ${name}: ${rupees(o.employerNps)} a year (${rupees(o.monthlyToNps)} a month) into NPS; tax ${rupees(
        o.tax,
      )} (saves ${rupees(o.taxSaved)}); in hand ${rupees(monthlyBefore(o.employerNps))} a month, a change of ${rupees(
        o.monthlyCashChange,
      )} a month.`,
    );
  }
  return out;
}

/** SmartPerks option at a salary: allowances paid tax-free as the employee spends by UPI. */
function perksLines(p: Persona, g: number, label: string): string[] {
  const o = perksOption({ grossSalary: g });
  if (!o) return [];
  const pay = monthlyPay(p, g, 0, o.amount);
  return [
    `${label}, SmartPerks (SalarySe's own benefit, suggest first): ${rupees(o.amount)} a year (${rupees(
      o.monthly,
    )} a month) of meals, fuel and phone spends paid as tax-free SmartPerks allowances; tax ${rupees(o.tax)} (saves ${rupees(
      o.taxSaved,
    )}); cash in hand ${rupees(pay.takeHome)} a month plus ${rupees(o.monthly)} in SmartPerks; no lock-in. Tax-free only for real spends the employer's SmartPerks plan covers.`,
  ];
}

export function buildFacts(p: Persona): string {
  const s = paydaySummary(p);
  const tax = salaryTax({ grossSalary: p.annualGross });
  const f: string[] = [];

  f.push(`PERSON: ${p.name || "the employee"}${p.role ? `, ${p.role}` : ""}. Salaried employee. Figures read from the payslip they uploaded.`);
  f.push(
    `PAYSLIP (${p.month}, per month): ` +
      [
        ...p.earnings.map((e) => `${e.label} ${rupees(e.amount)}`),
        `total pay ${rupees(s.gross)}`,
        ...p.deductions.map((d) => `${d.label} ${rupees(d.amount)}`),
        `income tax (TDS) cut ${rupees(p.tdsThisMonth)}`,
        `take-home ${rupees(s.takeHome)}`,
      ].join("; ") +
      ".",
  );
  f.push(
    `TAX CHECK (AprilSe rules engine, ${RULES.regime}, ${RULES.year}): ` +
      tax.working.map((w) => `${w.label} ${rupees(Math.abs(w.amount))}`).join("; ") +
      `. Expected tax a month ${rupees(s.tds.expectedMonthly)}; cut this month ${rupees(s.tds.actualMonthly)}: ${
        STATUS_WORDS[s.tds.status]
      }.`,
  );

  const basic = p.annualBasic;
  f.push(
    ...npsLines(
      npsCheck({ grossSalary: p.annualGross, annualBasic: basic, employerPf: Math.round(basic * 0.12) }),
      (nps) => monthlyPay(p, p.annualGross, nps).takeHome,
      `NPS at today's salary of ${lakhs(p.annualGross)}`,
    ),
  );
  // Someone with fuel or phone allowances moves exactly those to SmartPerks (the ALLOWANCES line),
  // so the generic SmartPerks amount is left out to keep the chat and the SmartPerks check in step.
  if (!p.unclaimedAllowances?.length) f.push(...perksLines(p, p.annualGross, `At today's salary of ${lakhs(p.annualGross)}`));

  if (p.raise) {
    const g = p.raise.newAnnualGross;
    const r = raiseImpact(p.annualGross, g);
    const after = monthlyPay(p, g);
    f.push(
      `RAISE: appraisal letter says ${lakhs(g)} (${rupees(g)}) a year from ${p.raise.from}, up from ${lakhs(
        p.annualGross,
      )}. Raise ${rupees(r.raise)} a year. Tax on the new salary ${rupees(r.after.total)} a year (taxable ${rupees(
        r.after.taxableIncome,
      )}; tax by slab ${rupees(r.after.slabTax)} + cess ${rupees(r.after.cess)}), about ${rupees(
        r.after.monthlyTax,
      )} a month. Take-home ${rupees(after.takeHome)} a month after the raise, up from ${rupees(
        s.takeHome,
      )}. Kept after extra tax ${rupees(r.keptAfterTax)} a year. The raise is in the next tax year: figures use 2026-27 rules, and Budget 2027 could change them.`,
    );
    const nb = annualBasicAt(p, g);
    f.push(
      ...npsLines(
        npsCheck({ grossSalary: g, annualBasic: nb, employerPf: Math.round(nb * 0.12) }),
        (nps) => monthlyPay(p, g, nps).takeHome,
        `NPS after the raise`,
      ),
    );
    f.push(...perksLines(p, g, "After the raise"));
  }

  if (p.unclaimedAllowances?.length) {
    const bills = annualBills(p);
    const withBills = salaryTax({ grossSalary: p.annualGross, exemptReimbursements: bills });
    f.push(
      `ALLOWANCES: ${p.unclaimedAllowances
        .map((a) => `${a.label.toLowerCase()} ${rupees(a.monthly)} a month`)
        .join(" and ")} (${rupees(bills / 12)} a month, ${rupees(
        bills,
      )} a year) are paid as taxable salary. Moved to SmartPerks (SalarySe's own benefit, suggest first; paid by UPI in the SalarySe app, claimed as they pay, no bill uploads), they are not taxed if the employer's plan covers them and the spending is real and for work (fuel for a vehicle the employee owns): tax would fall from ${rupees(
        tax.total,
      )} to ${rupees(withBills.total)} a year (taxable ${rupees(withBills.taxableIncome)}), and the employee keeps ${rupees(
        (tax.total - withBills.total) / 12,
      )} more a month. The SmartPerks check is Phase 2.`,
    );
  }

  if (p.outsideWork) {
    const w = p.outsideWork;
    const all = salaryTax({ grossSalary: p.annualGross, otherIncome: w.fees });
    f.push(
      `OUTSIDE WORK: ${w.what}; fees ${rupees(w.fees)} this year; the agency cut ${rupees(
        w.tdsCut,
      )} as TDS. Salary plus fees gives taxable income ${rupees(all.taxableIncome)}, and tax on that is ${rupees(
        all.total,
      )}, so the whole ${rupees(w.tdsCut)} can come back by filing an income tax return after the year ends (usually due by 31 July). Claiming it through a partner is Phase 2.`,
    );
  }

  f.push(
    `RULES: standard deduction ${rupees(RULES.standardDeduction)}; tax is ₹0 if taxable income is ₹12 lakh or less, so salary up to ${lakhs(
      ZERO_TAX_GROSS,
    )} pays no tax; just above that, marginal relief caps tax at the income above ₹12 lakh, plus 4% cess, so salaries from ${lakhs(
      ZERO_TAX_GROSS,
    )} to ${lakhs(
      marginalReliefEndGross(),
    )} keep less than at ${lakhs(ZERO_TAX_GROSS)}; employer NPS up to 14% of basic is not taxed in the new regime; PF and ESIC are savings and health cover, not tax; ESIC applies only up to ₹21,000 a month of pay; professional tax is a small state tax, not income tax; SmartPerks is SalarySe's own flexi-benefit product (fuel, meals, phone, internet, fitness, medical), claimed when the employee pays by UPI, with no bill uploads; employer NPS comes from the employer, and SalarySe does not sell it; up to ${lakhs(
      ZERO_TAX_GROSS,
    )} of salary the new regime always wins, because tax is already ₹0; above that, old versus new depends on rent, home loan and investments, so a CA should compare.`,
  );
  f.push(
    "NOT COVERED BY THE MVP: old regime comparison above ₹12.75L, capital gains, filing the return, tax notices, loans. For these, suggest talking to a CA.",
  );
  return f.join("\n");
}

/** Salaries the employee asks about ("18 lakh", "₹15L", "16,00,000"), for engine what-ifs. */
export function salaryMentions(text: string): number[] {
  const found = new Set<number>();
  for (const m of text.matchAll(/(\d+(?:\.\d+)?)\s*(lakh|lakhs|lac|लाख|l\b)/gi)) found.add(Math.round(Number(m[1]) * 1_00_000));
  for (const n of amountsIn(text)) found.add(n);
  for (const m of text.matchAll(/\b\d{1,2},\d{2},\d{3}\b/g)) found.add(Number(m[0].replace(/,/g, "")));
  return [...found].filter((n) => n >= 1_00_000 && n <= 5_00_00_000).slice(0, 2);
}

/** Engine results for salaries the employee asked about, so the AI can quote them without calculating. */
export function whatIfFacts(p: Persona, userText: string): string {
  return salaryMentions(userText)
    .map((g) => {
      const t = salaryTax({ grossSalary: g });
      const pay = monthlyPay(p, g);
      const nb = annualBasicAt(p, g);
      const lines = [
        `WHAT-IF (asked by the employee), salary ${lakhs(g)} (${rupees(g)}) a year: taxable ${rupees(t.taxableIncome)}; tax ${rupees(
          t.total,
        )} a year, about ${rupees(t.monthlyTax)} a month; take-home about ${rupees(pay.takeHome)} a month with today's pay structure.${
          t.marginalRelief ? ` Marginal relief applies (${rupees(t.marginalRelief)}).` : ""
        }`,
        ...npsLines(
          npsCheck({ grossSalary: g, annualBasic: nb, employerPf: Math.round(nb * 0.12) }),
          (nps) => monthlyPay(p, g, nps).takeHome,
          `NPS at ${lakhs(g)}`,
        ),
        ...perksLines(p, g, `At ${lakhs(g)}`),
      ];
      return lines.join("\n");
    })
    .join("\n");
}

const AMOUNT = /(?:₹|rs\.?\s?|inr\s?)\s?(\d[\d,]*(?:\.\d+)?)\s*(lakh|लाख|l\b|crore|करोड़)?/gi;

/** Every rupee amount in a text, as plain numbers (₹13.5L → 1350000). */
export function amountsIn(text: string): number[] {
  const out: number[] = [];
  for (const m of text.matchAll(AMOUNT)) {
    let n = Number(m[1].replace(/,/g, ""));
    const unit = (m[2] ?? "").toLowerCase();
    if (unit === "lakh" || unit === "लाख" || unit === "l") n *= 1_00_000;
    else if (unit === "crore" || unit === "करोड़") n *= 1_00_00_000;
    if (Number.isFinite(n)) out.push(Math.round(n));
  }
  return out;
}

/** Rupee amounts in a reply that don't appear in the facts or the user's own words. */
export function unknownAmounts(reply: string, ...sources: string[]): number[] {
  const allowed = new Set<number>([0]);
  for (const s of sources) for (const n of amountsIn(s)) allowed.add(n);
  return [...new Set(amountsIn(reply))].filter((n) => !allowed.has(n));
}
