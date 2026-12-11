// The sample payslips as the reader sees them, without opening the PDFs.
// tests/payslip.test.ts checks that reading each PDF gives exactly this.
import { classify, isoDate, type DedKey, type EarnKey, type PayslipRead } from "./payslip";
import { personaFromSlip, type Persona } from "./personas";
import { SAMPLE_SLIPS, type SampleSlip } from "./samples";

export function sampleRead(s: SampleSlip): PayslipRead {
  const earnings = s.earnings.map(([label, amount]) => {
    const k = classify(label);
    return { key: (k?.type === "earning" ? k.key : "other") as EarnKey, label, amount };
  });
  const deductions = s.deductions
    .filter(([label]) => classify(label)?.type === "deduction")
    .map(([label, amount]) => {
      const k = classify(label);
      return { key: (k?.type === "deduction" ? k.key : "other") as DedKey, label, amount };
    });
  const grossMonthly = earnings.reduce((t, e) => t + e.amount, 0);
  return {
    month: s.month,
    name: s.name,
    designation: s.designation,
    location: s.location,
    employer: s.employer,
    annualGross: s.annualGross,
    annualGrossPrinted: true,
    earnings,
    deductions,
    tds: s.expect.tds,
    employerNps: 0,
    grossMonthly,
    net: s.expect.net,
    raise: s.expect.raise ?? null,
    warnings: [],
    joined: isoDate(s.joined),
  };
}

export function samplePersona(id: string): Persona {
  const s = SAMPLE_SLIPS.find((x) => x.id === id);
  if (!s) throw new Error(`No sample payslip "${id}"`);
  return personaFromSlip(sampleRead(s));
}
