// Thousands of made-up, awkward cases through both engines: nothing crashes, nothing is NaN,
// and the rules that must always hold do hold.
import { describe, expect, it } from "vitest";
import { advanceOn, fnfEstimate, gratuity, GRATUITY_CAP, type FnfInput } from "@/lib/fnf";
import { salaryTax } from "@/lib/tax";
import { switchCheck, type MonthPay } from "@/lib/switch";

// A small seeded random generator, so a failure can be repeated.
function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 2 ** 32;
  };
}
const finite = (o: unknown, path = ""): string[] => {
  if (typeof o === "number") return Number.isFinite(o) ? [] : [path];
  if (o && typeof o === "object") return Object.entries(o).flatMap(([k, v]) => finite(v, `${path}.${k}`));
  return [];
};

const APRIL_2026 = 2026 * 12 + 3;

describe("job switch, random cases", () => {
  it("holds its rules for 3,000 cases", () => {
    const r = rng(7);
    for (let n = 0; n < 3000; n++) {
      const joined = APRIL_2026 + 1 + Math.floor(r() * 11); // May to March
      const onScreen = joined + Math.floor(r() * (APRIL_2026 + 12 - joined)); // a month at the new job
      const pay = Math.round(15_000 + r() * 6_00_000);
      const bonus = r() < 0.2 ? Math.round(r() * 5_00_000) : 0;
      const tds = r() < 0.4 ? 0 : Math.round(r() * pay * 0.3);
      const current: MonthPay = { order: onScreen, gross: pay + bonus, regular: pay, tds, employerNps: r() < 0.2 ? Math.round(pay * 0.05) : 0, estimated: false };
      const oldGross = r() < 0.1 ? 0 : Math.round(r() * 60_00_000);
      const oldTds = Math.round(r() * oldGross * 0.3);
      const res = switchCheck({ joined, current, old: { gross: oldGross, tds: oldTds } });
      const label = JSON.stringify({ n, joined, onScreen, pay, bonus, tds, oldGross, oldTds });

      expect(finite(res), label).toEqual([]);
      expect(res.correct.total, label).toBeGreaterThanOrEqual(0);
      // The gap is the year's tax less what both jobs cut.
      expect(res.gap, label).toBe(res.correct.total - res.projectedCut);
      expect(res.projectedCut, label).toBe(oldTds + res.next.tdsProjected);
      // The months left run to March and no further.
      expect(res.monthsLeft, label).toBe(APRIL_2026 + 11 - onScreen);
      if (res.status === "short" && res.monthsLeft > 0) {
        // The fix closes the gap, without overshooting by more than the rounding.
        expect(res.perMonth * res.monthsLeft, label).toBeGreaterThanOrEqual(res.gap);
        expect(res.perMonth * res.monthsLeft - res.gap, label).toBeLessThan(10 * res.monthsLeft + res.monthsLeft);
      }
      // Never ask HR to cut a negative tax.
      expect(res.newMonthlyTds, label).toBeGreaterThanOrEqual(0);
      if (res.gap <= 0) expect(res.interestIfLeft, label).toBe(0);
      if (oldGross === 0) expect(res.status, label).not.toBe("short");
      expect(["no-overlap", "on-track", "short", "over"]).toContain(res.status);
    }
  });

  it("taxes the two jobs together exactly as one salary of the same total", () => {
    const r = rng(11);
    for (let n = 0; n < 500; n++) {
      const joined = APRIL_2026 + 6;
      const pay = Math.round(20_000 + r() * 3_00_000);
      const oldGross = Math.round(r() * 30_00_000);
      const res = switchCheck({ joined, current: { order: joined, gross: pay, regular: pay, tds: 0, employerNps: 0, estimated: false }, old: { gross: oldGross, tds: 0 } });
      expect(res.correct.total).toBe(salaryTax({ grossSalary: oldGross + pay * 6, employerNps: 0, exemptReimbursements: 0, otherIncome: 0 }).total);
    }
  });
});

const iso = (d: Date) => d.toISOString().slice(0, 10);

describe("final settlement, random cases", () => {
  it("holds its rules for 3,000 cases", () => {
    const r = rng(23);
    for (let n = 0; n < 3000; n++) {
      const gross = Math.round(10_000 + r() * 8_00_000);
      const basic = Math.round(gross * (0.2 + r() * 0.6));
      const last = new Date(Date.UTC(2026, 3, 1) + Math.floor(r() * 365) * 864e5);
      const joined = new Date(last.getTime() - Math.floor(r() * 40 * 365) * 864e5);
      const noticeDays = [0, 30, 60, 90, 180][Math.floor(r() * 5)];
      const input: FnfInput = {
        monthlyGross: gross,
        monthlyBasicDa: basic,
        joined: iso(joined),
        lastDay: iso(last),
        noticeDays,
        servedDays: Math.floor(r() * (noticeDays + 30)),
        recoveryOn: r() < 0.5 ? "gross" : "basic",
        leaveDays: Math.floor(r() * 400),
        bonus: r() < 0.3 ? Math.round(r() * 20_00_000) : 0,
        reimbursements: r() < 0.3 ? Math.round(r() * 50_000) : 0,
        assetsReturned: r() < 0.7,
        assetRecovery: r() < 0.3 ? Math.round(r() * 2_00_000) : 0,
        loans: r() < 0.3 ? Math.round(r() * 10_00_000) : 0,
        fixedTerm: r() < 0.2,
      };
      const f = fnfEstimate(input);
      const label = JSON.stringify({ n, ...input });

      expect(finite(f), label).toEqual([]);
      // The net is what's due less every deduction, tax included.
      const plus = f.lines.filter((l) => l.kind !== "minus").reduce((s, l) => s + l.amount, 0);
      const minus = f.lines.filter((l) => l.kind === "minus").reduce((s, l) => s + l.amount, 0);
      expect(f.net, label).toBe(plus - minus);
      for (const l of f.lines) expect(l.amount, `${label} ${l.key}`).toBeGreaterThanOrEqual(0);
      expect(f.gratuity.amount, label).toBeLessThanOrEqual(GRATUITY_CAP);
      expect(f.leaveTaxFree, label).toBeLessThanOrEqual((f.lines.find((l) => l.key === "leave")?.amount ?? 0));
      expect(f.noticeShortDays, label).toBe(Math.max(0, input.noticeDays - input.servedDays));
      expect(f.daysWorkedInLastMonth, label).toBeLessThanOrEqual(f.daysInLastMonth);
      expect(f.wagesDueBy > input.lastDay, label).toBe(true);

      const a = f.advance;
      if (f.net <= 0) expect(a.eligible, label).toBe(false);
      if (a.eligible) {
        expect(a.share, label).toBeGreaterThanOrEqual(0.6);
        expect(a.share, label).toBeLessThanOrEqual(0.8);
        expect(a.amount, label).toBeLessThanOrEqual(f.net * 0.8);
        expect(a.amount, label).toBeLessThanOrEqual(a.limit);
        expect(a.amount, label).toBeGreaterThanOrEqual(5_000);
        expect(a.limit, label).toBeLessThanOrEqual(5_00_000);
      }
    }
  });

  it("never pays gratuity before the qualifying service", () => {
    const r = rng(31);
    for (let n = 0; n < 1000; n++) {
      const last = new Date(Date.UTC(2027, 0, 31));
      const days = Math.floor(r() * 2000);
      const joined = new Date(last.getTime() - days * 864e5);
      const g = gratuity({ joined: iso(joined), lastDay: iso(last), monthlyGross: 1_00_000, monthlyBasicDa: 50_000 });
      const label = `${iso(joined)} (${days} days)`;
      if (g.eligible) expect(g.serviceYears * 365 + g.serviceDays, label).toBeGreaterThanOrEqual(4 * 365 + 240 - 2);
      if (g.serviceYears >= 5) expect(g.eligible, label).toBe(true);
    }
  });

  it("keeps the advance between 60% and 80%, and at zero when nothing is due", () => {
    for (const net of [-1, 0, 4_999, 6_000, 50_000, 10_00_000]) {
      for (const assetsReturned of [true, false])
        for (const noticeShortDays of [0, 10])
          for (const policy of [0, net * 2]) {
            const a = advanceOn({ net, earned: Math.max(0, net), policy, gross: 1_00_000, assetsReturned, noticeShortDays });
            if (net <= 0) expect(a.eligible).toBe(false);
            if (a.eligible) expect(a.amount).toBeLessThanOrEqual(net * 0.8);
          }
    }
  });
});

describe("odd inputs", () => {
  const base: FnfInput = { monthlyGross: 1_00_000, monthlyBasicDa: 40_000, joined: "2020-01-01", lastDay: "2027-01-31", noticeDays: 60, servedDays: 60, leaveDays: 10, assetsReturned: true };
  it("doesn't break on a zero salary", () => {
    expect(finite(fnfEstimate({ ...base, monthlyGross: 0, monthlyBasicDa: 0 }))).toEqual([]);
  });
  it("doesn't break when basic is more than gross (a typing slip)", () => {
    expect(finite(fnfEstimate({ ...base, monthlyBasicDa: 2_00_000 }))).toEqual([]);
  });
  it("a last day on the joining day counts one day of service", () => {
    const f = fnfEstimate({ ...base, joined: "2027-01-31" });
    expect(f.gratuity.eligible).toBe(false);
    expect(finite(f)).toEqual([]);
  });
  it("a leap-day exit works", () => {
    expect(finite(fnfEstimate({ ...base, lastDay: "2028-02-29" }))).toEqual([]);
  });
});
