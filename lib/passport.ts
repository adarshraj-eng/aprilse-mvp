// Tax Passport: a record of this tax year's pay and tax, job by job, that a person can hand to a new
// employer's HR. It covers what Form 12B asks for (salary, professional tax, PF, tax cut) and adds
// where the person stands on the slabs, so the new employer can cut the right tax from the first month.
import { monthOrder, type PayslipRead, regularMonthly, taxableMonthly } from "./payslip";
import { RULES, taxOnIncome } from "./tax";
import { aprilOf, joinedThisYear, monthPayOf, monthsBetween, switchCheck, taxYearLabel, taxYearOf, type SwitchResult } from "./switch";

export type Stint = {
  kind: "previous" | "current";
  /** The employer's name, as read from this job's payslips, when they print it. */
  employer: string | null;
  /** Taken from the previous-employer figures printed on the new job's payslip, not from old payslips. */
  fromNewSlip?: boolean;
  /** First and last month, as month numbers (year × 12 + month index). */
  from: number;
  to: number;
  months: number;
  /** Months with no payslip, filled in from the others. */
  estimated: number;
  /** Payslips read for this job. */
  slips: number;
  gross: number;
  /** Each employer takes the ₹75,000 off its own pay: only one of them should count in the year. */
  stdDeduction: number;
  pf: number;
  pt: number;
  employerNps: number;
  tds: number;
};

export type SlabSpot = {
  /** Rate of the slab the last rupee falls in, and the next one up. */
  rate: number;
  nextRate: number | null;
  /** Income left before the next slab starts. */
  room: number;
  /** Still at or under the ₹12L rebate line: no tax if the year ends here. */
  underRebate: boolean;
  /** Income left before the rebate line, when under it. */
  toRebateLine: number;
};

export type Passport = {
  taxYear: string;
  name: string | null;
  /** The month the passport runs to. */
  asOf: number;
  switched: boolean;
  /** Joined the current job this tax year, after April: the month joined. */
  joined: number | null;
  stints: Stint[];
  total: { gross: number; pf: number; pt: number; employerNps: number; tds: number };
  /** Pay so far less the standard deduction once and employer NPS: what the next employer adds to. */
  taxableSoFar: number;
  slab: SlabSpot;
  /** Tax on the pay so far, if nothing more were earned this year. */
  taxIfNoMore: number;
  /** For a switch: what the new employer should cut each month to March. */
  hr: SwitchResult | null;
  /** A short code that changes if any number changes, so HR can check the copy it got. */
  code: string;
};

const round = Math.round;
const who = (s: string | null | undefined) => (s ?? "").toLowerCase().replace(/[^a-z]+/g, " ").trim().split(" ")[0] ?? "";
const lineSum = (s: PayslipRead, key: "pf" | "pt") => s.deductions.filter((d) => d.key === key).reduce((t, d) => t + d.amount, 0);

/** A job's months from its payslips; months with no payslip are taken as the average month without a bonus. */
function stintOf(kind: Stint["kind"], slips: PayslipRead[], from: number, to: number): Stint {
  const byMonth = new Map<number, PayslipRead>();
  for (const s of slips) {
    const o = monthOrder(s.month)!;
    if (o >= from && o <= to && !byMonth.has(o)) byMonth.set(o, s);
  }
  const known = [...byMonth.values()];
  const plain = known.filter((s) => !s.earnings.some((e) => e.oneOff));
  const basis = plain.length ? plain : known;
  const avg = (f: (s: PayslipRead) => number) => (basis.length ? basis.reduce((t, s) => t + f(s), 0) / basis.length : 0);
  const regular = (s: PayslipRead) => regularMonthly(s);
  const est = { gross: avg(regular), pf: avg((s) => lineSum(s, "pf")), pt: avg((s) => lineSum(s, "pt")), nps: avg((s) => s.employerNps), tds: avg((s) => s.tds) };

  let gross = 0, pf = 0, pt = 0, nps = 0, tds = 0, estimated = 0;
  for (const o of monthsBetween(from, to)) {
    const s = byMonth.get(o);
    if (s) {
      gross += taxableMonthly(s);
      pf += lineSum(s, "pf");
      pt += lineSum(s, "pt");
      nps += s.employerNps;
      tds += s.tds;
    } else {
      estimated++;
      gross += est.gross;
      pf += est.pf;
      pt += est.pt;
      nps += est.nps;
      tds += est.tds;
    }
  }
  gross = round(gross);
  // The name most of this job's payslips print.
  const names = known.map((s) => s.employer?.trim()).filter((n): n is string => Boolean(n));
  const employer = names.sort((a, b) => names.filter((n) => n === b).length - names.filter((n) => n === a).length)[0] ?? null;
  return {
    kind,
    employer,
    from,
    to,
    months: to - from + 1,
    estimated,
    slips: byMonth.size,
    gross,
    stdDeduction: Math.min(RULES.standardDeduction, gross),
    pf: round(pf),
    pt: round(pt),
    employerNps: round(nps),
    tds: round(tds),
  };
}

/** Where an income sits on the new-regime slabs. */
export function slabSpot(taxable: number): SlabSpot {
  let lower = 0;
  const slabs = RULES.slabs;
  for (let i = 0; i < slabs.length; i++) {
    const [upper, rate] = slabs[i];
    if (taxable < upper || upper === Infinity) {
      const next = slabs[i + 1];
      return {
        rate,
        nextRate: next ? next[1] : null,
        room: upper === Infinity ? 0 : upper - Math.max(taxable, lower),
        underRebate: taxable <= RULES.rebateIncomeLimit,
        toRebateLine: Math.max(0, RULES.rebateIncomeLimit - taxable),
      };
    }
    lower = upper;
  }
  return { rate: 0.3, nextRate: null, room: 0, underRebate: false, toRebateLine: 0 };
}

/** A short check code from the numbers: any change to them gives a different code. */
export function checkCode(parts: (number | string)[]): string {
  let h = 2166136261;
  for (const ch of parts.join("|")) {
    h ^= ch.charCodeAt(0);
    h = Math.imul(h, 16777619) >>> 0;
  }
  const abc = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let out = "";
  for (let i = 0; i < 4; i++) {
    out += abc[h % abc.length];
    h = Math.floor(h / abc.length);
  }
  return `APR-TP-${out}`;
}

/**
 * The passport for the person on the active payslip, in that payslip's tax year, up to its month.
 * `oldSlips` are payslips from an earlier job this year that aren't in the library.
 * Null when the payslip has no month.
 */
export function passportFor(library: PayslipRead[], active: PayslipRead, oldSlips: PayslipRead[] = []): Passport | null {
  const at = monthOrder(active.month);
  if (at === null) return null;
  const start = taxYearOf(at);
  const april = aprilOf(start);
  const person = who(active.name);
  const mine = [...new Set([active, ...library, ...oldSlips])].filter((s) => {
    const o = monthOrder(s.month);
    return o !== null && o <= at && taxYearOf(o) === start && (!person || !who(s.name) || who(s.name) === person);
  });

  const joinedIso = joinedThisYear(active);
  // Joined before this tax year: the job runs from April. Joined this year: from the joining month.
  const joinedOrder = active.joined ? (() => {
    const [y, m] = active.joined!.split("-").map(Number);
    return y * 12 + (m - 1);
  })() : null;
  const currentFrom = joinedIso ?? (joinedOrder !== null && joinedOrder > april && joinedOrder <= at ? joinedOrder : april);

  const stints: Stint[] = [];
  const before = mine.filter((s) => monthOrder(s.month)! < currentFrom);
  if (before.length) {
    const orders = before.map((s) => monthOrder(s.month)!);
    // Only the months between the first and last payslip of the old job: a gap before the new job isn't pay.
    stints.push(stintOf("previous", before, Math.min(...orders), Math.max(...orders)));
  } else if (currentFrom > april && active.previous && active.previous.gross > 0) {
    // No old payslips, but the new payslip prints the old job's pay and tax (its Form 12B figures).
    const pv = active.previous;
    stints.push({
      kind: "previous",
      employer: pv.employer,
      from: april,
      to: currentFrom - 1,
      months: currentFrom - april,
      estimated: 0,
      slips: 0,
      fromNewSlip: true,
      gross: round(pv.gross),
      stdDeduction: Math.min(RULES.standardDeduction, pv.gross),
      pf: 0,
      pt: round(pv.pt),
      employerNps: 0,
      tds: round(pv.tds),
    });
  }
  stints.push(stintOf("current", mine.filter((s) => monthOrder(s.month)! >= currentFrom), currentFrom, at));

  const total = {
    gross: stints.reduce((t, s) => t + s.gross, 0),
    pf: stints.reduce((t, s) => t + s.pf, 0),
    pt: stints.reduce((t, s) => t + s.pt, 0),
    employerNps: stints.reduce((t, s) => t + s.employerNps, 0),
    tds: stints.reduce((t, s) => t + s.tds, 0),
  };
  // Employer NPS paid outside salary is never in "salary paid", so it isn't taken off again.
  const taxableSoFar = Math.max(0, total.gross - Math.min(RULES.standardDeduction, total.gross));
  const switched = currentFrom > april;
  const prev = stints.find((s) => s.kind === "previous");

  // For a switch with the old job's pay known: the month-by-month fix for the new employer.
  const current = monthPayOf(active);
  const newJobSlips = mine.filter((s) => s !== active && monthOrder(s.month)! >= currentFrom).map((s) => monthPayOf(s)!);
  const hr = switched && prev && current ? switchCheck({ joined: currentFrom, current, newJobSlips, old: { gross: prev.gross, tds: prev.tds, employerNps: prev.employerNps } }) : null;

  return {
    taxYear: taxYearLabel(start),
    name: active.name,
    asOf: at,
    switched,
    joined: switched ? currentFrom : null,
    stints,
    total,
    taxableSoFar,
    slab: slabSpot(taxableSoFar),
    taxIfNoMore: taxOnIncome(taxableSoFar).total,
    hr,
    code: checkCode([taxYearLabel(start), active.name ?? "", at, ...stints.flatMap((s) => [s.from, s.to, s.gross, s.pf, s.pt, s.tds])]),
  };
}
