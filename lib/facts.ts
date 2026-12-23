// The facts the AI is allowed to use: the person's payslip and the rules engine's results.
// The AI explains these numbers; it never works out tax itself. A reply that quotes a
// rupee amount not found here (or in the user's question) is rejected.
import { bucketsFor } from "./buckets";
import { OLD_RULES, compareRegimes } from "./regime";
import { lakhs, rupees } from "./format";
import { foundBuckets } from "./found";
import { annualBills, monthlyPay, paydaySummary, annualBasicAt } from "./payday";
import type { Persona } from "./personas";
import { joinedThisYear, monthLabel, monthPayOf, switchCheck } from "./switch";
import { perksFor } from "./smartperks";
import { RULES, ZERO_TAX_GROSS, marginalReliefEndGross, npsCheck, raiseImpact, salaryTax, type NpsCheck } from "./tax";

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
  const o = perksFor(p, g);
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
  const pv = p.slip.previous;
  const joined = pv && pv.gross > 0 ? joinedThisYear(p.slip) : null;
  const current = joined !== null ? monthPayOf(p.slip) : null;
  if (pv && joined !== null && current) {
    const r = switchCheck({ joined, current, old: { gross: pv.gross, tds: pv.tds } });
    f.push(
      `JOB CHANGE THIS YEAR: joined this employer in ${monthLabel(joined)}. The payslip prints the previous employer's pay this year (${rupees(pv.gross)}) and tax cut (${rupees(pv.tds)})${
        pv.employer ? `, at ${pv.employer}` : ""
      }. Tax on the whole year, both jobs together: ${rupees(r.correct.total)}. Less the old job's ${rupees(pv.tds)}, this job should cut ${rupees(
        s.tds.expectedMonthly,
      )} a month over its ${r.next.months} months to March; that is where the expected monthly tax above comes from, not from the single-job yearly figure. At this month's rate ${rupees(
        r.projectedCut,
      )} would be cut by March (${r.gap < 0 ? `${rupees(-r.gap)} too much` : r.gap > 0 ? `${rupees(r.gap)} too little` : "about right"}); the fix is to cut ${rupees(r.newMonthlyTds)} a month from next month. The single-job yearly salary and tax elsewhere in these facts assume a full year at this job only.`,
    );
  }
  if (p.oneOff && p.oneOff > 0)
    f.push(
      `ONE-OFF PAY: this month includes ${rupees(p.oneOff)} of one-off pay (such as a bonus or arrears). It is counted once in the yearly salary of ${rupees(
        p.annualGross,
      )}, not every month, and its extra tax is expected in this month's cut.`,
    );
  if (p.oneOff && p.oneOff < 0)
    f.push(
      `UNPAID LEAVE: ${rupees(-p.oneOff)} was taken off this month's pay for unpaid leave (loss of pay); pay before it was ${rupees(
        s.gross - p.oneOff,
      )}, and ${rupees(s.gross)} after it.`,
    );
  if (p.slip.employerNps > 0)
    f.push(
      `EMPLOYER NPS ALREADY PAID: the slip shows the employer already puts ${rupees(p.slip.employerNps)} a month (${rupees(
        p.slip.employerNps * 12,
      )} a year) into NPS for the employee, outside the salary above and not taxed. The NPS lines below are only for room left on top of that; never suggest starting employer NPS as if it were new.`,
    );
  if (/^(march|february)/i.test(p.month))
    f.push(
      `FINANCIAL YEAR: this is the ${p.month} payslip, at the end of the financial year (April to March). Tax cut wrongly this year can no longer be fixed in later payslips this year; it comes back as a refund when the return is filed.`,
    );
  f.push(
    `CTC: if the employee mentions CTC, explain that CTC includes the employer's own share (PF, gratuity, insurance), so tax is worked out on the gross salary of ${rupees(
      p.annualGross,
    )} a year, not on CTC.`,
  );
  if (p.regime === "old")
    f.push(
      "REGIME: the slip says the employee chose the OLD tax regime. AprilSe's numbers are for the new regime. Never say the tax cut is wrong; say old-regime tax depends on rent, investments and deductions AprilSe can't see, give the new-regime figure for comparison, and suggest a CA to compare both.",
    );

  const basic = p.annualBasic;
  f.push(
    ...npsLines(
      npsCheck({ existingEmployerNps: (p.slip.employerNps ?? 0) * 12, grossSalary: p.annualGross, annualBasic: basic, employerPf: Math.round(basic * 0.12) }),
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
        npsCheck({ existingEmployerNps: (p.slip.employerNps ?? 0) * 12, grossSalary: g, annualBasic: nb, employerPf: Math.round(nb * 0.12) }),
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
    "NOT COVERED BY THE MVP: capital gains, filing the return, tax notices, loans, and old-regime cases beyond salary (let-out property, senior citizens, deductions other than rent, 80C, own NPS, health insurance and home-loan interest). For these, suggest talking to a CA.",
  );
  f.push(
    "ABOUT APRILSE (for questions about the app itself): AprilSe is a pay and tax coach inside the SalarySe app. It reads the employee's payslip (PDF, Word or photo), explains each line in simple words, checks whether the right income tax (TDS) is being cut, shows one step that could cut tax (SmartPerks first, then employer NPS), shows what a raise or bonus would do to tax and take-home, answers questions in English, Hindi and eight more Indian languages (checking general tax rules with Google Search and showing the sources), can read a screenshot, photo or PDF the employee attaches to a question, and books a call with a CA (a demo for now) only if the employee says yes, with a one-page case brief for the CA. It suggests; the employee or employer decides. It never moves money, changes payroll or files returns.",
    "HOW SMARTPERKS WORKS (from SalarySe's own pages): there is no wallet, prepaid card or claim form, and no bills to upload. The employee pays as usual by UPI in the SalarySe app, with their own money. SmartPerks spots eligible spends (such as food, fuel and phone), and that month's payroll pays the same amount of the employee's salary as a tax-free allowance instead of taxed salary. So pay does not go up; less of it goes in tax. The employer's plan sets a limit for each kind of spend; spends above it stay taxed. The employer must offer SmartPerks. It works in both tax regimes.",
    "NOT IN THIS DEMO YET: AprilSe does not see the employee's real spends. Save, under Cut tax, shows allowance buckets made from the payslip, with made-up spends and a demo of the nudge at payment and the over-limit warning. Real balances, a reminder when the employee pays by UPI in the SalarySe app, a reminder of unused allowance before the month ends, and a warning before a limit is crossed are planned for Phase 2, with SalarySe's payment data. They would only see payments made in the SalarySe app, not other UPI apps, cards or cash.",
  );
  const capped = p.deductions.some((d) => d.key === "pf" && d.amount === 1_800);
  if (capped)
    f.push(
      "PF LIMIT CHANGED: this payslip cuts ₹1,800 of PF, which was the limit until 16 September 2026. From 17 September 2026 the limit is ₹3,000 a month for wages of ₹25,000 or more, so later payslips may cut up to ₹1,200 more. It goes into the employee's own PF, and the employer adds the same.",
    );
  f.push(bucketFacts(p));
  f.push(regimeFacts(p));
  return f.join("\n");
}

/** Old versus new from the payslip alone, the same numbers the "Old or new" screen shows. */
function regimeFacts(p: Persona): string {
  const c = compareRegimes(p);
  if (c.newTax === 0)
    return `REGIME COMPARISON: on ${lakhs(c.salary)} the new regime's tax is ₹0, so the old regime can't do better; stay on the new regime.`;
  return `REGIME COMPARISON (AprilSe rules engine, old and new regimes 2026-27, from the payslip alone; the "Old or new regime" screen in the Save tab lets the employee add rent, 80C savings, health insurance, home-loan interest and own NPS): new regime tax ${rupees(
    c.newTax,
  )} a year. The old regime only wins if total old-regime deductions (with the ₹50,000 standard deduction) pass ${rupees(c.breakEven)}. The payslip shows ${rupees(
    c.fromPayslip,
  )} of them (standard deduction, PF, professional tax), so ${rupees(c.shortBy)} more would be needed. With only the payslip, old-regime tax would be ${rupees(c.old.total)}.`;
}

/** The allowance buckets the app shows for this payslip, so the chat can talk about them with the same numbers. */
function bucketFacts(p: Persona): string {
  const found = foundBuckets(p);
  return found.length
    ? `${smartPerksFacts(p)}\nOTHER ALLOWANCE BUCKETS (made from this payslip's own lines, shown on Home and in the Save tab): ${found
        .map((x) => `${x.label.en} ${rupees(x.monthly)} a month${x.isNew ? " (new: AprilSe had no category for it)" : ""}`)
        .join(", ")}. These are paid as salary; AprilSe knows no tax-free rule for them, so no saving is claimed. HR can say whether bills could make any of them tax-free.`
    : smartPerksFacts(p);
}

function smartPerksFacts(p: Persona): string {
  const b = bucketsFor(p);
  if (b.kind === "none")
    return b.why === "zero-tax"
      ? "ALLOWANCE BUCKETS: none, because tax is already ₹0, so spending through SmartPerks would save nothing."
      : "ALLOWANCE BUCKETS: none; the payslip has no allowance that could move to SmartPerks.";
  const list = b.buckets
    .map((x) => `${x.label.en} ${rupees(x.monthly)} a month (${x.fromSlip ? "on the payslip" : "suggested"})`)
    .join(", ");
  const where =
    b.kind === "slip"
      ? "made from the allowances on this payslip"
      : b.kind === "raise"
        ? `planned for the raise from ${b.from}, at ${lakhs(b.salary)} a year`
        : "suggested from the special allowance; AprilSe's split, the employer's SmartPerks plan sets the real limits";
  return `ALLOWANCE BUCKETS (shown in the Save tab, ${where}): ${list}; ${rupees(b.monthly)} a month in all. Spent through SmartPerks, used fully, tax goes from ${rupees(
    b.taxBefore,
  )} to ${rupees(b.taxAfter)} a year. The spends shown in the app are made up for the demo.`;
}

/** Salaries the employee asks about ("18 lakh", "₹15L", "16,00,000"), for engine what-ifs. */
export function salaryMentions(text: string): number[] {
  const found = new Set<number>();
  for (const m of text.matchAll(/(\d+(?:\.\d+)?)\s*(lakh|lakhs|lac|लाख|l\b)/gi)) found.add(Math.round(Number(m[1]) * 1_00_000));
  for (const n of amountsIn(text)) found.add(n);
  for (const m of text.matchAll(/\b\d{1,2},\d{2},\d{3}\b/g)) found.add(Number(m[0].replace(/,/g, "")));
  return [...found].filter((n) => n >= 1_00_000 && n <= 5_00_00_000).slice(0, 2);
}

/**
 * What the employee is asking about: a new salary ("at 18 lakh"), a bonus on top of this
 * year's pay ("a bonus of ₹50,000"), or a raise by a percentage ("a 20% hike") or an amount
 * ("a raise of 2 lakh"). Each comes with the yearly income the engine should work out.
 */
export type WhatIf =
  | { kind: "salary"; gross: number }
  | { kind: "bonus"; gross: number; amount: number }
  | { kind: "hike-pct"; gross: number; pct: number }
  | { kind: "hike-amount"; gross: number; amount: number };

// Hindi letters with a dot (ज़, ढ़) can be typed two ways, so every pattern and question is normalised first.
const nfc = (s: string) => s.normalize("NFC");
const AMT = nfc(String.raw`(?:₹|rs\.?\s?|inr\s?)?\s?(\d[\d,]*(?:\.\d+)?)\s*(lakhs?|lacs?|l(?![a-z])|k(?![a-z])|thousand|हज़ार|हजार|लाख)?`);
const BONUS_WORD = nfc(String.raw`(?:bonus|incentive|बोनस|इंसेंटिव)`);
const HIKE_WORD = nfc(String.raw`(?:hike|raise|increment|increase|appraisal|हाइक|बढ़ोतरी|बढ़ोत्तरी|इंक्रीमेंट)`);
const LAKH_UNIT = new RegExp(nfc("^(lakhs?|lacs?|l|लाख)$"));
const THOUSAND_UNIT = new RegExp(nfc("^(k|thousand|हज़ार|हजार)$"));

function toRupees(num: string, unit: string | undefined): number {
  const n = Number(num.replace(/,/g, ""));
  const u = nfc((unit ?? "").toLowerCase());
  if (LAKH_UNIT.test(u)) return Math.round(n * 1_00_000);
  if (THOUSAND_UNIT.test(u)) return Math.round(n * 1_000);
  return Math.round(n);
}

/** The first amount written next to one of the words, before it ("50k bonus") or after it ("bonus of 50k"). */
function amountBeside(text: string, word: string): number | null {
  const after = new RegExp(`${word}\\s*(?:of|is|worth|by|:|ka|का|की)?\\s*${AMT}`, "i").exec(text);
  const before = new RegExp(`${AMT}\\s*(?:rupees\\s*|रुपये\\s*)?(?:ka\\s*|का\\s*|की\\s*|as\\s*(?:a\\s*)?)?${word}`, "i").exec(text);
  for (const m of [after, before]) {
    if (!m) continue;
    const n = toRupees(m[1], m[2]);
    if (n >= 1_000 && n <= 1_00_00_000) return n;
  }
  return null;
}

/** Up to two what-ifs in a question, worked out against today's yearly salary. */
export function whatIfsIn(question: string, base: number): WhatIf[] {
  const text = nfc(question);
  const out: WhatIf[] = [];
  const used = new Set<number>();
  const bonus = amountBeside(text, BONUS_WORD);
  if (bonus) {
    out.push({ kind: "bonus", gross: base + bonus, amount: bonus });
    used.add(bonus);
  }
  if (new RegExp(HIKE_WORD, "i").test(text)) {
    const pct = /(\d+(?:\.\d+)?)\s*(?:%|percent|per cent|प्रतिशत)/i.exec(text);
    const p = pct ? Number(pct[1]) : 0;
    if (p > 0 && p <= 200) out.push({ kind: "hike-pct", gross: Math.round(base * (1 + p / 100)), pct: p });
    else {
      // "a raise of 2 lakh" adds to pay; "a raise to 13.5 lakh" is a new salary, read below.
      const by = new RegExp(`${HIKE_WORD}\\s*(?:of|by|ka|का|की)\\s*${AMT}|${AMT}\\s*(?:ka\\s*|का\\s*|की\\s*)?${HIKE_WORD}`, "i").exec(text);
      const n = by ? toRupees(by[1] ?? by[3], by[2] ?? by[4]) : 0;
      if (n >= 1_000 && n <= 1_00_00_000) {
        out.push({ kind: "hike-amount", gross: base + n, amount: n });
        used.add(n);
      }
    }
  }
  // "My CTC is 15 lakh" is not a salary: CTC includes the employer's own share.
  const ctc = /\bctc\b|cost to (the )?company/i.test(text);
  if (!ctc) for (const g of salaryMentions(text)) if (!used.has(g)) out.push({ kind: "salary", gross: g });
  return out.filter((w) => w.gross > 0).slice(0, 2);
}

/** "₹8.64L (₹8,64,000)" when the short form is exact, otherwise just "₹8,64,123". */
function both(g: number): string {
  const short = lakhs(g);
  return amountsIn(short)[0] === g ? `${short} (${rupees(g)})` : rupees(g);
}

/** Engine results for salaries, bonuses and raises the employee asked about, so the AI can quote them without calculating. */
export function whatIfFacts(p: Persona, userText: string, when = "asked by the employee"): string {
  const today = salaryTax({ grossSalary: p.annualGross }).total;
  return whatIfsIn(userText, p.annualGross)
    .map((w) => {
      const g = w.gross;
      const t = salaryTax({ grossSalary: g });
      if (w.kind === "bonus") {
        const extra = Math.max(0, t.total - today);
        return `WHAT-IF (${when}), a bonus of ${rupees(w.amount)} this year on top of today's salary of ${rupees(
          p.annualGross,
        )}: income for the year ${both(g)}; taxable ${rupees(t.taxableIncome)}; tax ${rupees(t.total)} for the year against ${rupees(
          today,
        )} without the bonus, so the bonus adds ${rupees(extra)} of tax and about ${rupees(w.amount - extra)} of it is left after tax. A bonus is taxed as salary in the year it is paid.${
          t.marginalRelief ? ` Marginal relief applies (${rupees(t.marginalRelief)}).` : ""
        }`;
      }
      const pay = monthlyPay(p, g);
      const nb = annualBasicAt(p, g);
      const lead =
        w.kind === "hike-pct"
          ? `WHAT-IF (${when}), a ${w.pct}% raise takes salary from ${rupees(p.annualGross)} to ${both(g)} a year`
          : w.kind === "hike-amount"
            ? `WHAT-IF (${when}), a raise of ${rupees(w.amount)} takes salary from ${rupees(p.annualGross)} to ${both(g)} a year`
            : `WHAT-IF (${when}), salary ${lakhs(g)} (${rupees(g)}) a year`;
      const lines = [
        `${lead}: taxable ${rupees(t.taxableIncome)}; tax ${rupees(
          t.total,
        )} a year, about ${rupees(t.monthlyTax)} a month; take-home about ${rupees(pay.takeHome)} a month with today's pay structure.${
          t.marginalRelief ? ` Marginal relief applies (${rupees(t.marginalRelief)}).` : ""
        }`,
        ...npsLines(
          npsCheck({ existingEmployerNps: (p.slip.employerNps ?? 0) * 12, grossSalary: g, annualBasic: nb, employerPf: Math.round(nb * 0.12) }),
          (nps) => monthlyPay(p, g, nps).takeHome,
          `NPS at ${lakhs(g)}`,
        ),
        ...perksLines(p, g, `At ${lakhs(g)}`),
      ];
      return lines.join("\n");
    })
    .join("\n");
}

// "₹13.5L" and "₹2 lakh" are lakhs; in "₹720, L.W.F." the L is the next line's label, not a unit.
const AMOUNT = /(?:₹|rs\.?\s?|inr\s?)\s?(\d+(?:,\d+)*(?:\.\d+)?)(?:\s*(lakh|लाख|crore|करोड़)|(l)(?![a-z]|\.[a-z]))?/gi;

/** Every rupee amount in a text, as plain numbers (₹13.5L → 1350000). */
export function amountsIn(text: string): number[] {
  const out: number[] = [];
  for (const m of text.matchAll(AMOUNT)) {
    let n = Number(m[1].replace(/,/g, ""));
    const unit = (m[2] ?? m[3] ?? "").toLowerCase();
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

/**
 * Amounts fixed by the tax rules themselves (slabs, limits, deductions, rebates) for the new and old
 * regimes, straight from the rules engine. The same for everyone, so the chat may quote them when it
 * explains a general rule (such as "80C goes up to ₹1,50,000").
 */
export const STATUTORY_AMOUNTS: readonly number[] = [
  ...new Set(
    [
      RULES.standardDeduction,
      ...RULES.slabs.map(([upper]) => upper),
      RULES.rebateIncomeLimit,
      RULES.rebateMax,
      ...RULES.surcharge.map(([above]) => above),
      RULES.retirementCap,
      ZERO_TAX_GROSS,
      OLD_RULES.standardDeduction,
      ...OLD_RULES.slabs.map(([upper]) => upper),
      OLD_RULES.rebateIncomeLimit,
      OLD_RULES.rebateMax,
      ...OLD_RULES.surcharge.map(([above]) => above),
      OLD_RULES.cap80C,
      OLD_RULES.capOwnNps,
      OLD_RULES.capHealth,
      OLD_RULES.capHealthSenior,
      OLD_RULES.capHomeLoan,
      OLD_RULES.capProfessionalTax,
    ].filter((n) => Number.isFinite(n)),
  ),
];

/**
 * The chat's number check. A rupee amount in a live AI reply must be one of: the engine's facts for
 * this person, something the employee typed, a fixed amount from the tax rules, or an amount inside a
 * part of the reply that Google Search grounding says a web page supports. Returns the ones that are none of these.
 */
export function replyUnknownAmounts(reply: string, o: { facts: string; userWords: string; grounded?: string[] }): number[] {
  const allowed = new Set<number>([0, ...STATUTORY_AMOUNTS]);
  for (const s of [o.facts, o.userWords, ...(o.grounded ?? [])]) for (const n of amountsIn(s)) allowed.add(n);
  return [...new Set(amountsIn(reply))].filter((n) => !allowed.has(n));
}
