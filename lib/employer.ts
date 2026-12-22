// The employer side: checks a payroll file before it closes, with the same rules engine as the employee app.
// It works on data the employer's payroll already holds. Nothing an employee types, uploads or asks comes here.
import { oldTaxOnIncome, OLD_RULES } from "./regime";
import { salaryTax } from "./tax";

export type StaffRow = {
  id: string;
  team: string;
  /** Pay from this employer for the whole tax year, without the bonus. */
  pay: number;
  bonus: number;
  /** Tax cut by this employer before this month. */
  taxToDate: number;
  taxThisMonth: number;
  regime: "new" | "old";
  /** Old-regime claims the employer has accepted, besides the standard deduction. */
  claims: number;
  /** Pay and tax from an earlier job this year (Form 122). */
  prevPay: number;
  prevTax: number;
};

export type Reason = "clear" | "joiner" | "bonus" | "low" | "none-owed" | "high";
export type StaffCheck = {
  row: StaffRow;
  /** Tax due for the year. */
  due: number;
  /** Tax that will have been cut by March if this month's amount carries on. */
  byMarch: number;
  /** byMarch minus due: negative is short, positive is extra. */
  gap: number;
  reason: Reason;
  /** What to cut in each month left, this one included. */
  fixMonthly: number;
  /** Already cut beyond the year's tax: comes back through the employee's return. */
  refund: number;
};

export const REASONS: Record<Exclude<Reason, "clear">, { name: string; why: string }> = {
  joiner: { name: "Joined mid-year", why: "Pay from the earlier job isn't counted, so too little tax is being cut." },
  bonus: { name: "Bonus not taxed", why: "The bonus isn't in the yearly tax yet." },
  low: { name: "Too little tax", why: "The monthly cut doesn't reach the year's tax by March." },
  "none-owed": { name: "Tax cut, none owed", why: "The year's tax is ₹0, so nothing should be cut." },
  high: { name: "Too much tax", why: "The monthly cut goes past the year's tax by March." },
};

/** Payroll months, April first; the number is how many months are left, counting that month. */
export const PAYROLL_MONTHS = ["April", "May", "June", "July", "August", "September", "October", "November", "December", "January", "February", "March"] as const;
export const monthsLeft = (month: string) => 12 - Math.max(0, PAYROLL_MONTHS.indexOf(month as (typeof PAYROLL_MONTHS)[number]));

const taxOn = (gross: number, r: StaffRow) =>
  r.regime === "old" ? oldTaxOnIncome(gross - Math.min(OLD_RULES.standardDeduction, gross) - r.claims).total : salaryTax({ grossSalary: gross }).total;

export function checkStaff(r: StaffRow, left: number): StaffCheck {
  const due = taxOn(r.pay + r.bonus + r.prevPay, r);
  const byMarch = Math.round(r.taxToDate + r.taxThisMonth * left + r.prevTax);
  const gap = byMarch - due;
  const leeway = Math.max(1_000, due * 0.05);
  const near = (tax: number) => Math.abs(byMarch - r.prevTax - tax) <= Math.max(1_000, tax * 0.05);
  let reason: Reason = "clear";
  if (due === 0 && byMarch > 0) reason = "none-owed";
  else if (gap > leeway) reason = "high";
  else if (gap < -leeway) {
    if (r.prevPay > 0 && near(taxOn(r.pay + r.bonus, r))) reason = "joiner";
    else if (r.bonus > 0 && near(taxOn(r.pay + r.prevPay, r))) reason = "bonus";
    else reason = "low";
  }
  const paid = r.taxToDate + r.prevTax;
  return { row: r, due, byMarch, gap, reason, fixMonthly: Math.max(0, Math.ceil((due - paid) / left)), refund: Math.max(0, paid - due) };
}

export type Report = { all: StaffCheck[]; clear: number; short: StaffCheck[]; extra: StaffCheck[]; shortBy: number; extraBy: number };

/** The whole payroll, exceptions largest first. */
export function checkPayroll(rows: StaffRow[], left: number): Report {
  const all = rows.map((r) => checkStaff(r, left));
  const bySize = (a: StaffCheck, b: StaffCheck) => Math.abs(b.gap) - Math.abs(a.gap);
  const short = all.filter((c) => c.reason === "joiner" || c.reason === "bonus" || c.reason === "low").sort(bySize);
  const extra = all.filter((c) => c.reason === "none-owed" || c.reason === "high").sort(bySize);
  return {
    all,
    clear: all.length - short.length - extra.length,
    short,
    extra,
    shortBy: -short.reduce((t, c) => t + c.gap, 0),
    extraBy: extra.reduce((t, c) => t + c.gap, 0),
  };
}

// ---------- Reading and writing the payroll file ----------

const HEADERS: Record<keyof StaffRow, RegExp> = {
  id: /^(employee|emp|staff)?\s*(id|code|no|number)$/,
  team: /^(team|department|dept|function)$/,
  pay: /^(yearly|annual|year)\s*(pay|gross|salary|ctc gross)$|^gross (salary )?(for the )?year$/,
  bonus: /^(bonus|incentive|variable)( pay| paid)?$/,
  taxToDate: /^(tax|tds)\s*(cut |deducted )?(so far|to date|till date|ytd)$/,
  taxThisMonth: /^(tax|tds)\s*(this )?month$/,
  regime: /^(tax )?regime$/,
  claims: /^(old regime )?(claims|deductions|declared deductions|exemptions)$/,
  prevPay: /^(earlier|previous|prev|old) (job|employer) (pay|salary|income)$/,
  prevTax: /^(earlier|previous|prev|old) (job|employer) (tax|tds)$/,
};
const NEEDED = ["id", "pay", "taxToDate", "taxThisMonth"] as const;
const TITLE: Record<keyof StaffRow, string> = {
  id: "Employee ID",
  team: "Team",
  pay: "Yearly pay",
  bonus: "Bonus",
  taxToDate: "Tax so far",
  taxThisMonth: "Tax this month",
  regime: "Regime",
  claims: "Old regime claims",
  prevPay: "Earlier job pay",
  prevTax: "Earlier job tax",
};
export const MAX_ROWS = 50_000;

/** Splits CSV text into cells, honouring quotes. Commas, semicolons and tabs all work. */
export function csvCells(text: string): string[][] {
  const src = text.replace(/^﻿/, "");
  const first = src.split(/\r?\n/, 1)[0];
  const sep = [",", ";", "\t"].sort((a, b) => first.split(b).length - first.split(a).length)[0];
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (quoted) {
      if (ch !== '"') cell += ch;
      else if (src[i + 1] === '"') cell += src[i++];
      else quoted = false;
    } else if (ch === '"' && !cell.trim()) {
      quoted = true;
      cell = "";
    } else if (ch === sep) {
      row.push(cell);
      cell = "";
    } else if (ch === "\n") {
      rows.push([...row, cell]);
      row = [];
      cell = "";
    } else if (ch !== "\r") cell += ch;
  }
  if (cell || row.length) rows.push([...row, cell]);
  return rows.map((r) => r.map((c) => c.trim())).filter((r) => r.some(Boolean));
}

export type FileRead = { rows: StaffRow[]; skipped: string[] };

/** Reads a payroll CSV. Throws with a plain reason when the file can't be used; odd rows are skipped and listed. */
export function readPayrollCsv(text: string): FileRead {
  const cells = csvCells(text);
  if (cells.length < 2) throw new Error("This file has no staff rows. Save the payroll sheet as CSV and try again.");
  const head = cells[0].map((h) => h.toLowerCase().replace(/[^a-z]+/g, " ").trim());
  const col = Object.fromEntries((Object.keys(HEADERS) as (keyof StaffRow)[]).map((k) => [k, head.findIndex((h) => HEADERS[k].test(h))])) as Record<keyof StaffRow, number>;
  const missing = NEEDED.filter((k) => col[k] < 0);
  if (missing.length) throw new Error(`These columns are missing: ${missing.map((k) => TITLE[k]).join(", ")}. Download the sample file to see the format.`);
  if (cells.length - 1 > MAX_ROWS) throw new Error(`This demo checks up to ${MAX_ROWS.toLocaleString("en-IN")} staff at a time.`);
  const rows: StaffRow[] = [];
  const skipped: string[] = [];
  const seen = new Set<string>();
  cells.slice(1).forEach((r, i) => {
    const raw = (k: keyof StaffRow) => (col[k] < 0 ? "" : (r[col[k]] ?? ""));
    const num = (k: keyof StaffRow) => {
      const s = raw(k).replace(/₹|rs\.?|inr|,|\s/gi, "");
      return s === "" || s === "-" ? 0 : Number(s);
    };
    const id = raw("id");
    const n = { pay: num("pay"), bonus: num("bonus"), taxToDate: num("taxToDate"), taxThisMonth: num("taxThisMonth"), claims: num("claims"), prevPay: num("prevPay"), prevTax: num("prevTax") };
    const line = `Row ${i + 2}`;
    if (!id) return void skipped.push(`${line}: no employee ID`);
    if (seen.has(id)) return void skipped.push(`${line}: ${id} appears twice`);
    const bad = (Object.keys(n) as (keyof typeof n)[]).find((k) => !Number.isFinite(n[k]) || n[k] < 0);
    if (bad) return void skipped.push(`${line}: "${raw(bad)}" isn't an amount for ${TITLE[bad]}`);
    if (!n.pay) return void skipped.push(`${line}: no yearly pay`);
    seen.add(id);
    rows.push({ id, team: raw("team") || "No team", ...n, regime: /old/i.test(raw("regime")) ? "old" : "new" });
  });
  if (!rows.length) throw new Error(`No row could be read. ${skipped[0] ?? ""}`.trim());
  return { rows, skipped };
}

// A cell that starts like a formula is made plain text, so opening the file in a spreadsheet can't run it.
const cell = (v: string | number) => {
  const s = typeof v === "string" && /^[=+\-@\t\r]/.test(v) ? `'${v}` : String(v);
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
const csv = (rows: (string | number)[][]) => `﻿${rows.map((r) => r.map(cell).join(",")).join("\r\n")}\r\n`;

/** The payroll file in the format AprilSe reads. */
export const payrollCsv = (rows: StaffRow[]) =>
  csv([Object.values(TITLE), ...rows.map((r) => (Object.keys(TITLE) as (keyof StaffRow)[]).map((k) => r[k]))]);

/** The exceptions, for payroll to correct. */
export const exceptionsCsv = (list: StaffCheck[]) =>
  csv([
    ["Employee ID", "Team", "Reason", "Tax due for the year", "Tax by March at this rate", "Difference", "Cut now each month", "Comes back in the return"],
    ...list.map((c) => [c.row.id, c.row.team, c.reason === "clear" ? "" : REASONS[c.reason].name, c.due, c.byMarch, c.gap, c.fixMonthly, c.refund]),
  ]);

// ---------- Sample company: 2,000 made-up staff, the same every time ----------

export const TEAMS = [
  ["Engineering", 640],
  ["Support", 480],
  ["Sales", 420],
  ["Operations", 300],
  ["Finance", 96],
  ["People", 60],
  ["Legal", 4],
] as const;
export const SAMPLE_MONTH = "January";
export const SAMPLE_SIZE = 2_000;

/** Steps that visit every one of the 2,000 staff once, so each group below has an exact size. */
const mix = (i: number, step: number, from: number) => (i * step + from) % SAMPLE_SIZE;
const teamAt = (n: number) => {
  let end = 0;
  for (const [name, size] of TEAMS) if (n < (end += size)) return name;
  return TEAMS[0][0];
};

export function sampleCompany(): StaffRow[] {
  return Array.from({ length: SAMPLE_SIZE }, (_, i) => {
    const k = mix(i, 1013, 17);
    const wobble = mix(i, 337, 91) / SAMPLE_SIZE; // 0 to 1
    const base = { id: `S${String(i + 1).padStart(4, "0")}`, team: teamAt(mix(i, 1777, 5)), bonus: 0, regime: "new" as const, claims: 0, prevPay: 0, prevTax: 0 };
    const at = (n: number) => Math.round(n / 1_000) * 1_000;
    const done = 12 - monthsLeft(SAMPLE_MONTH);
    const even = (tax: number) => ({ taxToDate: Math.round((tax / 12) * done), taxThisMonth: Math.round(tax / 12) });
    // 41 joined mid-year: payroll taxes only what it pays, not the earlier job.
    if (k < 41) {
      const here = 5 + (k % 4); // months at this employer by March
      const monthly = at(1_15_000 + wobble * 60_000);
      const pay = monthly * here;
      const tax = salaryTax({ grossSalary: pay }).total;
      const prevPay = at(monthly * 0.85) * (12 - here);
      const prevTax = salaryTax({ grossSalary: prevPay }).total;
      return { ...base, pay, prevPay, prevTax, taxToDate: Math.round((tax / here) * (here - 3)), taxThisMonth: Math.round(tax / here) };
    }
    // 29 got a bonus that isn't in the yearly tax yet.
    if (k < 70) {
      const pay = at(13_80_000 + wobble * 9_00_000);
      return { ...base, pay, bonus: at(80_000 + wobble * 1_20_000), ...even(salaryTax({ grossSalary: pay }).total) };
    }
    // 30 have tax cut though the year's tax is ₹0.
    if (k < 100) return { ...base, pay: at(9_00_000 + wobble * 3_60_000), ...even(12_000 + at(wobble * 20_000)) };
    // 1,470 owe nothing and have nothing cut.
    if (k < 1_570) return { ...base, pay: at(2_60_000 + wobble * 9_80_000), taxToDate: 0, taxThisMonth: 0 };
    // 430 owe tax and it is being cut correctly; 45 of them chose the old regime.
    const pay = at(13_60_000 + wobble ** 2 * 26_00_000);
    if (k < 1_615) {
      const claims = 4_50_000;
      return { ...base, pay, regime: "old" as const, claims, ...even(oldTaxOnIncome(pay - OLD_RULES.standardDeduction - claims).total) };
    }
    return { ...base, pay, ...even(salaryTax({ grossSalary: pay }).total) };
  });
}

export type ProofStatus = "done" | "pending" | "returned";
export type TeamProofs = { team: string; size: number } & Record<ProofStatus, number>;

/** Investment proofs (Form 124) and earlier-job details (Form 122): 1,240 done, 510 pending, 250 returned. */
export function sampleProofs(): TeamProofs[] {
  const done = [448, 264, 218, 189, 75, 44, 2];
  const returned = [70, 72, 63, 31, 8, 5, 1];
  return TEAMS.map(([team, size], i) => ({ team, size, done: done[i], returned: returned[i], pending: size - done[i] - returned[i] }));
}

/** Groups smaller than this are never shown to HR. */
export const MIN_GROUP = 10;
export type TeamUse = { team: string; size: number; hidden: true } | { team: string; size: number; hidden: false; using: number; topics: [string, number][] };

const TOPICS: Record<string, [string, number][]> = {
  Engineering: [["Old or new regime", 38], ["Raise and tax", 27], ["Leaving and settlement", 14]],
  Support: [["Why PF went up", 44], ["Payslip lines", 29], ["ESIC", 12]],
  Sales: [["Tax on incentives", 41], ["Fuel and phone", 26], ["Old or new regime", 13]],
  Operations: [["Why PF went up", 47], ["Payslip lines", 24], ["ESIC", 15]],
  Finance: [["Old or new regime", 35], ["NPS", 28], ["Raise and tax", 16]],
  People: [["Payslip lines", 33], ["Old or new regime", 25], ["NPS", 17]],
};
const USE: Record<string, number> = { Engineering: 0.52, Support: 0.44, Sales: 0.39, Operations: 0.36, Finance: 0.58, People: 0.61 };

/** What each team asks about, as group totals. A small team comes back with nothing in it, so no screen can show it. */
export const sampleUse = (): TeamUse[] =>
  TEAMS.map(([team, size]) => (size < MIN_GROUP ? { team, size, hidden: true } : { team, size, hidden: false, using: Math.round(size * USE[team]), topics: TOPICS[team] }));

// ---------- Why did my pay change: the PF ceiling, from 17 September 2026 ----------

export const PF_BEFORE = 15_000;
export const PF_AFTER = 25_000;
export type PfChange = { before: number; after: number; more: number; takeHomeDown: number; employerMore: number };

/** Employee PF at 12% of basic, capped at the wage ceiling, before and after the change. */
export function pfChange(basic: number, insideCtc: boolean): PfChange {
  const before = Math.round(Math.min(basic, PF_BEFORE) * 0.12);
  const after = Math.round(Math.min(basic, PF_AFTER) * 0.12);
  const more = after - before;
  // When the employer's share sits inside CTC, the employee's pay funds both.
  return { before, after, more, takeHomeDown: insideCtc ? more * 2 : more, employerMore: more };
}

// ---------- Savings: honest about who gains ----------

export type Plan = { staff: number; taxedShare: number; taxedPay: number; way: "perks" | "nps"; monthly: number; actShare: number };
export type PlanResult = { taxed: number; untaxed: number; savedEach: number; acting: number; staffGain: number; fee: number; perHead: number };

/** AprilSe's price per employee a month. Our own starting point, not agreed with anyone. */
export const pricePerHead = (staff: number) => (staff <= 1_000 ? 25 : staff <= 5_000 ? 20 : 12);

export function planResult(p: Plan): PlanResult {
  const taxed = Math.round(p.staff * p.taxedShare);
  const before = salaryTax({ grossSalary: p.taxedPay }).total;
  // NPS: up to 14% of basic, with basic at half of pay as the labour codes expect.
  const yearly = p.way === "nps" ? Math.min(p.monthly * 12, p.taxedPay * 0.5 * 0.14) : p.monthly * 12;
  const after = salaryTax({ grossSalary: p.taxedPay, ...(p.way === "nps" ? { employerNps: yearly } : { exemptReimbursements: yearly }) }).total;
  const savedEach = before - after;
  const acting = Math.round(taxed * p.actShare);
  const perHead = pricePerHead(p.staff);
  return { taxed, untaxed: p.staff - taxed, savedEach, acting, staffGain: acting * savedEach, fee: p.staff * perHead * 12, perHead };
}
