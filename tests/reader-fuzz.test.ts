// 2,000 random payslips, laid out as a PDF would give them (positioned text), mixing layouts, column
// sets (full month, actual, arrears, YTD), amount formats ("₹ 1,23,456.00", "Rs. 5,700", "28,500/-"),
// month and date formats, titles in names, bilingual labels, employer contributions, tax worksheets,
// leave tables and previous-employer blocks. The reader must get every one exactly right.
import { describe, expect, it } from "vitest";
import { readPayslip, type TextItem } from "@/lib/payslip";

function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

type Line = { label: string; amount: number; rate?: number; arrears?: number; ytd?: number };
const MONTHS = "January February March April May June July August September October November December".split(" ");

// Labels a real payslip uses, by what they are.
const REGULAR = ["House Rent Allowance", "HRA", "H.R.A.", "Special Allowance", "Conveyance Allowance", "Medical Allowance", "Dearness Allowance", "Children Education Allowance", "Leave Travel Allowance", "Shift Allowance", "City Compensatory Allowance", "Statutory Bonus", "Flexible Benefit Plan", "Uniform Allowance", "Telephone Allowance", "Food Allowance", "मकान किराया भत्ता (HRA)", "VDA"];
const ONE_OFF = ["Performance Bonus", "Joining Bonus", "Leave Encashment", "Arrears", "Spot Award", "Retention Bonus", "RSU Perquisite", "Notice Period Buyout", "Diwali Bonus", "Referral Bonus"];
const DEDUCTIONS = ["Provident Fund", "EPF", "Professional Tax", "Prof. Tax", "ESIC", "Labour Welfare Fund", "Loan Recovery", "Salary Advance", "Canteen", "Group Mediclaim", "VPF", "NPS Employee", "Cafeteria", "Society", "CGHS", "Meal Card", "भविष्य निधि (PF)", "Insurance Premium"];
const TAXES = [["Income Tax"], ["TDS"], ["T.D.S."], ["Income Tax", "Health & Education Cess"], ["Income Tax", "Surcharge", "Education Cess"]];
const FIRST = ["Asha", "Ravi", "Meenakshi", "Gurpreet", "Farida", "Joseph", "Lakshmi", "Arun", "Zoya", "Venkata"];
const LAST = ["Iyer", "Sharma", "Khan", "Das", "Reddy", "Patil", "Mukherjee", "D'Souza", "Singh"];
const COMPANIES = ["Kestrel Motors Ltd", "Orchid Retail Pvt. Ltd.", "Banyan Infra Projects Limited", "Cobalt Software Labs", "Harbor Logistics LLP", "Indus Foods Private Limited"];

const fmt = (r: () => number, n: number, style: number) => {
  const neg = n < 0;
  const a = Math.abs(n);
  const g = a.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const w = Math.round(a).toLocaleString("en-IN");
  const s = [g, `₹ ${g}`, `Rs. ${w}`, `${Math.round(a)}`, `${w}/-`, `INR ${g}`][style];
  return neg ? (style === 4 ? `(${w}.00)` : `-${s}`) : s;
};

function make(seed: number) {
  const r = rng(seed);
  const pick = <T,>(a: readonly T[]) => a[Math.floor(r() * a.length)];
  const style = Math.floor(r() * 6);
  const items: TextItem[] = [];
  let y = 800;
  const SIZE = 9.5;
  const w = (s: string, size = SIZE) => s.length * size * 0.5;
  const text = (s: string, x: number, size = SIZE) => items.push({ str: s, x, y, fontSize: size });
  const right = (s: string, edge: number) => items.push({ str: s, x: edge - w(s), y, fontSize: SIZE });
  const down = (n = 14) => (y -= n);

  // Header: company, address, title with the month.
  const employer = pick(COMPANIES);
  const mi = 3 + Math.floor(r() * 9);
  const year = 2026;
  const month = `${MONTHS[mi]} ${year}`;
  text(employer, 40, 15);
  down(18);
  text("Plot 4, Industrial Area, an invented city 560001", 40, 8);
  down();
  const titles = [
    `Payslip for the month of ${month}`,
    `Salary Slip for ${MONTHS[mi].slice(0, 3)}-${year}`,
    `Pay Slip - ${MONTHS[mi].toUpperCase()} ${year}`,
    `Salary Statement · Month: ${String(mi + 1).padStart(2, "0")}/${year}`,
  ];
  text(pick(titles), 40, 11);
  down(20);

  // Details.
  const first = pick(FIRST);
  const last = pick(LAST);
  const nameTrue = `${first} ${last}`;
  const shownName = r() < 0.3 ? `${pick(["Mr.", "Ms.", "Dr.", "Smt."])} ${nameTrue}` : nameTrue;
  text("Employee Name", 40);
  text(r() < 0.2 ? shownName.toUpperCase() : shownName, 150);
  text("Designation", 320);
  text("Analyst", 420);
  down();
  text("Date of Joining", 40);
  text(pick(["14-Mar-2019", "01/06/2018", "1st April 2015", "2017-08-21"]), 150);
  text("PAN", 320);
  text("ABCDE1234F", 420);
  down(22);

  // Pay lines.
  const basic = 10_000 + Math.round(r() * 1_90_000);
  const earn: Line[] = [{ label: pick(["Basic", "Basic Salary", "Basic Pay", "मूल वेतन (Basic)"]), amount: basic }];
  const used = new Set<string>();
  for (let i = 0, n = 1 + Math.floor(r() * 6); i < n; i++) {
    const l = pick(REGULAR);
    if (used.has(l) || [...used].some((u) => /hra|h\.r\.a/i.test(u) && /hra|h\.r\.a/i.test(l))) continue;
    used.add(l);
    earn.push({ label: l, amount: Math.round(r() * 40_000) + 100 });
  }
  if (r() < 0.4) earn.push({ label: pick(ONE_OFF), amount: Math.round(r() * 1_00_000) + 1_000 });
  const ded: Line[] = [];
  const dused = new Set<string>();
  for (let i = 0, n = 1 + Math.floor(r() * 5); i < n; i++) {
    const l = pick(DEDUCTIONS);
    if (dused.has(l)) continue;
    dused.add(l);
    ded.push({ label: l, amount: Math.round(r() * 5_000) + 50 });
  }
  const taxLines: Line[] = pick(TAXES).map((label) => ({ label, amount: Math.round(r() * 20_000) }));

  // Unpaid days: a full-month column and an actual column.
  const layout = Math.floor(r() * 4); // 0 two columns · 1 stacked + actual · 2 stacked full/actual/arrears/ytd · 3 stacked actual + ytd
  if (layout === 2)
    for (const e of earn) {
      e.rate = e.amount;
      if (r() < 0.3) e.amount = Math.round((e.amount * 27) / 30);
      if (r() < 0.2) e.arrears = Math.round(r() * 5_000) + 100;
      e.ytd = e.rate * (mi - 2);
    }
  if (layout === 3) for (const e of [...earn, ...ded, ...taxLines]) e.ytd = e.amount * (mi - 2) + 7;

  const grossTrue = earn.reduce((t, e) => t + e.amount + (e.arrears ?? 0), 0);
  const dedTrue = ded.reduce((t, d) => t + d.amount, 0);
  const tdsTrue = taxLines.reduce((t, d) => t + d.amount, 0);
  const all = [...ded, ...taxLines];
  const money = (n: number) => fmt(r, n, style);

  if (layout === 0) {
    text("Earnings", 40);
    right("Amount", 260);
    text("Deductions", 300);
    right("Amount", 520);
    down();
    for (let i = 0; i < Math.max(earn.length, all.length); i++) {
      const e = earn[i];
      const d = all[i];
      if (e) {
        text(e.label, 40);
        right(money(e.amount), 260);
      }
      if (d) {
        text(d.label, 300);
        right(money(d.amount), 520);
      }
      down();
    }
    text("Gross Earnings", 40);
    right(money(grossTrue), 260);
    text("Total Deductions", 300);
    right(money(dedTrue + tdsTrue), 520);
    down();
  } else {
    const cols: [string, (l: Line) => number | undefined][] =
      layout === 1
        ? [["Amount", (l) => l.amount]]
        : layout === 2
          ? [["Full Month", (l) => l.rate], ["Actual", (l) => l.amount], ["Arrears", (l) => l.arrears], ["YTD", (l) => l.ytd]]
          : [["Current Month", (l) => l.amount], ["YTD", (l) => l.ytd]];
    const edges = cols.map((_, i) => 300 + i * 90);
    const table = (head: string, lines: Line[], total: [string, number]) => {
      text(head, 40);
      cols.forEach(([c], i) => right(c, edges[i]));
      down();
      for (const l of lines) {
        text(l.label, 40);
        cols.forEach(([, f], i) => {
          const v = f(l);
          if (v !== undefined) right(money(v), edges[i]);
        });
        down();
      }
      text(total[0], 40);
      right(money(total[1]), edges[cols.findIndex(([c]) => /amount|actual|current/i.test(c))]);
      down(20);
    };
    table(pick(["Earnings", "आय / Earnings"]), earn, ["Gross Earnings", grossTrue]);
    // A deductions table has only the current month (and YTD) column.
    const dcols = cols;
    void dcols;
    table("Deductions", all, ["Total Deductions", dedTrue + tdsTrue]);
  }
  const netTrue = grossTrue - dedTrue - tdsTrue;
  text(`Net Pay: ${money(netTrue)}`, 40);
  down(24);

  // Extra blocks that must not change this month's pay.
  let npsTrue = 0;
  if (r() < 0.5) {
    text("Employer Contributions (not part of gross)", 40);
    down();
    text("Employer PF", 40);
    right(money(1_800), 260);
    down();
    if (r() < 0.6) {
      npsTrue = Math.round(r() * 20_000) + 500;
      text(pick(["Employer NPS Contribution", "NPS (Employer) u/s 80CCD(2)", "ER NPS"]), 40);
      right(money(npsTrue), 260);
      down();
    }
    down(10);
  }
  if (r() < 0.5) {
    text(pick(["Income Tax Computation (Annual)", "Tax Worksheet", "Computation of Income Tax"]), 40);
    down();
    for (const [l, a] of [["Gross Salary", grossTrue * 12], ["Basic Salary (annual)", basic * 12], ["Less: Standard Deduction", 75_000], ["Deduction u/s 80C", 1_50_000], ["Professional Tax", 2_400], ["Taxable Income", grossTrue * 11], ["Income Tax Payable", tdsTrue * 12], ["Health and Education Cess", 4_000]] as [string, number][]) {
      text(l, 40);
      right(money(a), 520);
      down();
    }
    down(10);
  }
  if (r() < 0.3) {
    text("Leave Balance", 40);
    down();
    for (const l of ["Earned Leave", "Casual Leave"]) {
      text(l, 40);
      right("12", 300);
      right("2", 360);
      right("10", 420);
      down();
    }
  }
  return { items, truth: { name: nameTrue, employer, month, gross: grossTrue, ded: dedTrue, tds: tdsTrue, net: netTrue, nps: npsTrue } };
}

describe("2,000 random payslips are read exactly", () => {
  it("every one", () => {
    const bad: string[] = [];
    for (let seed = 1; seed <= 2_000; seed++) {
      const { items, truth: w } = make(seed);
      try {
        const s = readPayslip(items);
        const got = {
          name: s.name,
          employer: s.employer,
          month: s.month,
          gross: Math.round(s.grossMonthly),
          ded: Math.round(s.deductions.reduce((t, d) => t + d.amount, 0)),
          tds: Math.round(s.tds),
          net: Math.round(s.net),
          nps: s.employerNps,
        };
        const want = { ...w, gross: Math.round(w.gross), ded: Math.round(w.ded), tds: Math.round(w.tds), net: Math.round(w.net) };
        const diff = (Object.keys(want) as (keyof typeof want)[]).filter((k) => (typeof want[k] === "number" ? Math.abs((got[k] as number) - (want[k] as number)) > 1 : got[k] !== want[k]));
        if (diff.length) bad.push(`seed ${seed}: ${diff.map((k) => `${k} got ${JSON.stringify(got[k])} want ${JSON.stringify(want[k])}`).join("; ")}`);
      } catch (e) {
        bad.push(`seed ${seed}: threw ${(e as Error).message}`);
      }
    }
    expect(bad.slice(0, 15), `${bad.length} of 2000 wrong`).toEqual([]);
  }, 120_000);
});
