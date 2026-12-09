import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { DEMO_PAYMENTS, allowanceSoFar, bucketsFor, demoSpent, leftIn, pay } from "@/lib/buckets";
import type { PayslipRead } from "@/lib/payslip";
import { readPages } from "@/lib/payslip-many";
import { pdfPages } from "@/lib/payslip-pdf";
import { personaFromSlip } from "@/lib/personas";
import { samplePersona } from "@/lib/sample-persona";
import { SAMPLE_SLIPS } from "@/lib/samples";
import { salaryTax } from "@/lib/tax";

const plan = (id: string) => bucketsFor(samplePersona(id));
const shape = (id: string) => {
  const b = plan(id);
  return b.kind === "none" ? b : { kind: b.kind, buckets: b.buckets.map((x) => [x.key, x.monthly, x.fromSlip]), taxBefore: b.taxBefore, taxAfter: b.taxAfter };
};

describe("allowance buckets are made from the payslip", () => {
  it("uses the fuel and phone allowances printed on the payslip", () => {
    expect(shape("arjun")).toEqual({ kind: "slip", buckets: [["fuel", 2000, true], ["phone", 1500, true]], taxBefore: 26000, taxAfter: 0 });
  });

  it("suggests buckets from the special allowance when there is tax to save and no allowance on the slip", () => {
    expect(shape("meera")).toEqual({ kind: "suggested", buckets: [["phone", 1000, false], ["fuel", 2000, false], ["meals", 2417, false]], taxBefore: 67600, taxAfter: 0 });
    const farhan = plan("farhan");
    expect(farhan.kind).toBe("suggested");
    if (farhan.kind !== "none") {
      expect(farhan.monthly).toBe(10_000);
      expect(farhan.taxAfter).toBe(salaryTax({ grossSalary: 18_00_000, exemptReimbursements: 1_20_000 }).total);
    }
  });

  it("makes none when tax is already ₹0, and plans them for a raise that brings tax", () => {
    expect(shape("sunita")).toEqual({ kind: "none", why: "zero-tax" });
    expect(shape("neha")).toEqual({ kind: "none", why: "zero-tax" });
    const riya = plan("riya");
    expect(riya.kind).toBe("raise");
    if (riya.kind !== "none") {
      expect(riya.from).toBe("April 2027");
      expect(riya.taxBefore).toBeGreaterThan(0);
      expect(riya.taxAfter).toBeLessThan(riya.taxBefore);
    }
  });

  it.each(SAMPLE_SLIPS.map((s) => s.id))("%s: buckets never exceed the special allowance or the tax they can save", (id) => {
    const p = samplePersona(id);
    const b = bucketsFor(p);
    if (b.kind === "none") return;
    const suggested = b.buckets.filter((x) => !x.fromSlip).reduce((t, x) => t + x.monthly, 0);
    const special = p.earnings.filter((e) => e.key === "special" || e.key === "other").reduce((t, e) => t + e.amount, 0);
    expect(suggested).toBeLessThanOrEqual((special * b.salary) / p.annualGross);
    expect(b.taxAfter).toBeGreaterThanOrEqual(0);
    expect(b.buckets.every((x) => x.monthly > 0)).toBe(true);
  });
});

describe("spends and nudges (demo)", () => {
  const arjun = plan("arjun");
  if (arjun.kind === "none") throw new Error("Arjun should have buckets");
  const start = demoSpent(arjun.buckets);

  it("starts part-used, with the same numbers as the preview", () => {
    expect(start).toEqual({ fuel: 1500, phone: 799 });
    expect(leftIn(arjun.buckets, start).total).toBe(1201);
  });

  it("counts a payment against its bucket, warns when it goes over the limit, and says when there's no bucket", () => {
    const phone = pay(arjun.buckets, start, DEMO_PAYMENTS[1]);
    expect([phone.tone, phone.body.en]).toEqual(["ok", "Counted as Phone: ₹402 left tax-free this month."]);
    const fuel = pay(arjun.buckets, start, DEMO_PAYMENTS[0]);
    expect([fuel.tone, fuel.body.en]).toEqual(["over", "₹300 of it went over your Fuel limit of ₹2,000. That part is taxed as salary."]);
    const again = pay(arjun.buckets, fuel.spent, DEMO_PAYMENTS[0]);
    expect(again.body.en).toBe("Your Fuel bucket was already used up, so all ₹800 is taxed as salary.");
    const meal = pay(arjun.buckets, start, DEMO_PAYMENTS[2]);
    expect([meal.tone, meal.spent]).toEqual(["none", start]);
    expect(meal.body.hi).toContain("खाना आपकी बकेट में नहीं है");
  });
});

describe("months uploaded", () => {
  it("adds up fuel and phone allowance taxed as salary across the months uploaded", async () => {
    const buf = readFileSync(path.join(__dirname, "..", "public", "samples", "arjun-6-months.pdf"));
    const slips = readPages(await pdfPages(new Uint8Array(buf))).slips;
    const latest = slips.find((s) => s.month === "December 2026")!;
    expect(allowanceSoFar(slips, latest)).toEqual({ months: slips.length, amount: 3500 * slips.length });
    expect(allowanceSoFar([latest], latest)).toBeNull();
  });
});

describe("unseen payslips", () => {
  const DIR = path.join(__dirname, "fixtures", "unseen");
  const truth = JSON.parse(readFileSync(path.join(DIR, "truth.json"), "utf8"));
  const files = readdirSync(DIR).filter((f) => truth[f] && f.endsWith(".pdf"));
  it.each(files)("%s: buckets are sensible", async (file) => {
    const slips: PayslipRead[] = readPages(await pdfPages(new Uint8Array(readFileSync(path.join(DIR, file))))).slips;
    const p = personaFromSlip(slips[0]);
    const b = bucketsFor(p);
    if (b.kind === "none") return;
    expect(b.buckets.length).toBeGreaterThan(0);
    expect(b.taxAfter).toBeLessThanOrEqual(b.taxBefore);
    expect(Number.isFinite(b.monthly) && b.monthly > 0).toBe(true);
  });
});
