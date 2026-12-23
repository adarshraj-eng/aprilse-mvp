// New allowances, however a payslip writes them and lays them out: each must be read as pay, with the right amount,
// and get its own bucket. Real PDFs first (scripts/make-allowance-payslips.mts), then names, then 600 random slips.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { earningKind } from "@/lib/allowances";
import { htmlToItems } from "@/lib/docx";
import { slipFromAi } from "@/lib/ai-read";
import { foundBuckets } from "@/lib/found";
import { plainLabel } from "@/lib/labels";
import { classify, readPayslip, sumTo, type PayslipRead, type TextItem } from "@/lib/payslip";
import { readPayslipPdf } from "@/lib/payslip-pdf";
import { personaFromSlip } from "@/lib/personas";

const DIR = "tests/fixtures/allowances";
type Truth = { earnings: [string, number][]; gross: number; net: number; tds: number; buckets: Record<string, number> };
const truth = JSON.parse(readFileSync(`${DIR}/truth.json`, "utf8")) as Record<string, Truth>;
const buckets = (s: PayslipRead) => Object.fromEntries(foundBuckets(personaFromSlip(s)).map((b) => [`${b.label.en}${b.isNew ? "*" : ""}`, b.monthly]));

describe("real PDFs with unusual allowances", () => {
  it.each(Object.keys(truth))("%s", async (file) => {
    const s = await readPayslipPdf(new Uint8Array(readFileSync(`${DIR}/${file}`)));
    const want = truth[file];
    expect(s.earnings.map((e) => e.amount)).toEqual(want.earnings.map(([, n]) => n));
    expect([s.grossMonthly, s.net, s.tds]).toEqual([want.gross, want.net, want.tds]);
    expect(s.warnings.join(" ")).not.toMatch(/weren't recognised|doesn't match/);
    expect(buckets(s)).toEqual(want.buckets);
  });
});

describe("names", () => {
  // Every way of writing a kind AprilSe knows lands on that kind.
  it.each<[string, string[]]>([
    ["conveyance", ["Conv. Allow", "CONV ALLCE", "Trspt Allow", "TPT ALLOWANCE", "Transp. Allw", "Travelling Allowance", "T.A.", "0250 Conveyance", "यात्रा भत्ता", "Vahan Bhatta"]],
    ["phone", ["Mob. Allw", "Tel & Mob Allw", "Comm. Allowance", "Cell Allowance", "मोबाइल भत्ता"]],
    ["internet", ["Net Allowance", "Wifi Allw", "Data Card"]],
    ["meals", ["Tiffin Allowance", "Refreshment Allw", "Canteen Subsidy", "Lunch Subsidy", "Bhojan Bhatta", "भोजन भत्ता", "Cafeteria Allowance"]],
    ["education", ["CHILD EDU ALLW", "Chld Edn All", "Edu Allow", "CEA"]],
    ["medical", ["Med Allow", "MEDCL ALLW", "चिकित्सा भत्ता"]],
    ["lta", ["L.T.A.", "LTC", "Leave Travel Assistance", "Leave Fare Allowance"]],
    ["washing", ["Wash. Allow", "Washing Allw", "धुलाई भत्ता"]],
    ["relocation", ["Relocation Allowance"]],
    ["cca", ["COLA", "City Allowance", "Location Allowance"]],
  ])("%s", (id, labels) => {
    for (const l of labels) expect([l, earningKind(l)?.id]).toEqual([l, id]);
  });

  it("basic, rent and special pay, however they are shortened", () => {
    const key = (l: string) => { const k = classify(l); return k?.type === "earning" ? k.key : k?.type; };
    for (const l of ["1010 Basic", "BasicPay", "मूल वेतन"]) expect([l, key(l)]).toEqual([l, "basic"]);
    for (const l of ["H R Allowance", "H. Rent Allow", "House Allowance", "HouseRentAllw", "मकान किराया भत्ता"]) expect([l, key(l)]).toEqual([l, "hra"]);
    for (const l of ["Spl. All", "SPLALL", "SPL_ALLOWANCE", "Splc Allw", "Sp. Allowance", "FBP", "विशेष भत्ता"]) expect([l, key(l)]).toEqual([l, "special"]);
  });

  it("an allowance is pay even when its name sounds like a deduction or a detail", () => {
    for (const l of ["Insurance Allowance", "Electricity Allw", "Club Allowance", "Society Allowance", "ID Card Allowance", "Bank Holiday Allowance", "Loan Subsidy"])
      expect([l, classify(l)?.type]).toEqual([l, "earning"]);
    for (const l of ["Loan Recovery", "Club Deduction", "Electricity", "Canteen", "Conveyance Recovery", "Society Dues"]) expect([l, classify(l)?.type]).toEqual([l, "deduction"]);
    for (const l of ["HRA Exemption", "Allowances exempt u/s 10", "Total Allowances YTD"]) expect(classify(l)?.type).not.toBe("earning");
  });

  it("spells labels out only to understand them", () => {
    for (const [a, b] of [["Chld Edn All", "child education allowance"], ["PetCareAllowance", "Pet Care allowance"], ["E001 - Pet Care", "Pet Care"], ["80CCD(2) NPS", "80CCD(2) NPS"], ["Overall Rating", "Overall Rating"], ["Income Tax", "Income Tax"], ["Professional Tax", "Professional Tax"]]) expect(plainLabel(a)).toBe(b);
  });

  it("finds the one set of lines that makes up a gap, and gives up when two would", () => {
    expect(sumTo([4000, 1200, 2300], 7500)).toEqual([0, 1, 2]);
    expect(sumTo([500, 500], 500)).toBeNull();
    expect(sumTo([100], 999)).toBeNull();
  });
});

describe("other ways in", () => {
  it("a Word table", () => {
    const tr = (...c: string[]) => `<tr>${c.map((x) => `<td><p>${x}</p></td>`).join("")}</tr>`;
    const s = readPayslip(htmlToItems(`<p>Payslip for November 2026</p><table>${tr("Earnings", "Amount", "Deductions", "Amount")}${tr("Basic", "60,000", "PF", "7,200")}${tr("Spl. Allw", "30,000", "Income Tax", "3,000")}${tr("Pottery Class Allw", "1,500", "", "")}${tr("Gross Earnings", "91,500", "Total Deductions", "10,200")}</table><p>Net Pay: 81,300</p>`));
    expect(buckets(s)).toEqual({ "Pottery class*": 1500 });
    expect(s.net).toBe(81_300);
  });
  it("a photo read by AI", () => {
    const s = slipFromAi({ month: "November 2026", earnings: [["Basic", 60_000], ["SPL ALL", 30_000], ["ID Card Allw", 400], ["Aquarium Care", 900]].map(([label, amount]) => ({ label, amount })), deductions: [{ label: "PF", amount: 7_200 }], incomeTax: 3_000, netPay: 81_100 })!;
    expect(buckets(s)).toEqual({ "ID card*": 400, "Aquarium care*": 900 });
  });
  it("no totals to prove it: an unknown line is reported, never quietly counted", () => {
    const row = (y: number, a: string, b: string): TextItem[] => [{ str: a, x: 40, y }, { str: b, x: 300, y }];
    const s = readPayslip([...row(700, "Basic", "50,000.00"), ...row(680, "Zumba Class", "1,000.00"), ...row(660, "Income Tax", "1,000.00")]);
    expect(s.grossMonthly).toBe(50_000);
    expect(s.warnings.join(" ")).toContain("Not used: Zumba Class");
  });
});

// Random slips: invented allowances, written in random ways, in seven layouts. Every line must come out right.
const rng = (seed: number) => () => {
  seed = (seed + 0x6d2b79f5) >>> 0;
  let t = Math.imul(seed ^ (seed >>> 15), seed | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const NEW = "Pet Care,Elder Care,Pottery Class,Toll Pass,Stargazing,Home Office,Parking,Musical Instrument,Creche,Sabbatical Support,Board Games,Garden Upkeep,Winter Clothing,Museum Pass,Bicycle Repair,Podcast Studio,Swimming Pool,Hearing Aid".split(",");
const WRITE: ((n: string) => string)[] = [
  (n) => `${n} Allowance`, (n) => `${n.toUpperCase()} ALLW`, (n) => `${n} Allow.`, (n) => `${n.replace(/ /g, "")}Allowance`, (n) => `${n.replace(/ /g, "_")}_Allowance`,
  (n) => `1${n.length}05 ${n} Allw`, (n) => `Other Allowance - ${n}`, (n) => `Allowance for ${n}`, (n) => `${n.toUpperCase().replace(/ /g, "-")}-ALLOWANCE`, (n) => n,
];
describe("600 random payslips with new allowances", () => {
  it("reads every line and makes every bucket", () => {
    const wrong: string[] = [];
    for (let seed = 1; seed <= 600; seed++) {
      const r = rng(seed);
      const pick = <T,>(a: readonly T[]) => a[Math.floor(r() * a.length)];
      const money = (n: number) => n.toLocaleString("en-IN", { minimumFractionDigits: 2 });
      const names = [...NEW].sort(() => r() - 0.5).slice(0, 1 + Math.floor(r() * 4));
      const fresh = names.map((n) => [n, pick(WRITE)(n), 500 + Math.floor(r() * 9_000)] as const);
      const earn: [string, number][] = [["Basic", 40_000 + Math.floor(r() * 60_000)], ["HRA", 20_000], ["Spl. Allw", 15_000 + Math.floor(r() * 9_000)], ...fresh.map(([, l, n]): [string, number] => [l, n])];
      const ded: [string, number][] = [["Provident Fund", 4_800], ["Prof. Tax", 200], ["Income Tax", 1_000 + Math.floor(r() * 9_000)]];
      const gross = earn.reduce((t, e) => t + e[1], 0), off = ded.reduce((t, e) => t + e[1], 0);
      const items: TextItem[] = [{ str: "Payslip for November 2026", x: 40, y: 800 }];
      let y = 760;
      const put = (...cells: [string, number][]) => { for (const [str, x] of cells) if (str) items.push({ str, x, y, fontSize: 9, width: str.length * 4.6 }); y -= 18; };
      const layout = Math.floor(r() * 7);
      if (layout === 0) {
        put(["Earnings", 40], ["Amount", 230], ["Deductions", 320], ["Amount", 500]);
        for (let i = 0; i < earn.length; i++) put([earn[i][0], 40], [money(earn[i][1]), 230], [ded[i]?.[0] ?? "", 320], [ded[i] ? money(ded[i][1]) : "", 500]);
        put(["Gross Earnings", 40], [money(gross), 230], ["Total Deductions", 320], [money(off), 500]);
      } else if (layout === 1) {
        for (const [l, n] of earn) put([l, 40], [money(n), 300]);
        put(["Gross Salary", 40], [money(gross), 300]);
        for (const [l, n] of ded) put([l, 40], [money(n), 300]);
        put(["Total Deductions", 40], [money(off), 300]);
      } else if (layout === 2) for (const [l, n] of [...earn, ...ded]) put([l, 40], [money(n), 300]);
      else if (layout === 3) {
        put(["Earnings", 40], ["Full Month", 200], ["Actual", 300], ["YTD", 400]);
        for (const [l, n] of earn) put([l, 40], [money(n), 200], [money(n), 300], [money(n * 8), 400]);
        put(["Gross Earnings", 40], [money(gross), 200], [money(gross), 300], [money(gross * 8), 400]);
        put(["Deductions", 40], ["Amount", 300]);
        for (const [l, n] of ded) put([l, 40], [money(n), 300]);
      } else if (layout === 4) {
        put(["Earnings", 40]);
        for (const [l, n] of earn) put([`${l} : ${money(n)}`, 40]);
        put([`Gross Salary : ${money(gross)}`, 40]);
        put(["Deductions", 40]);
        for (const [l, n] of ded) put([`${l} : ${money(n)}`, 40]);
      } else if (layout === 5) {
        put(["Particulars", 40], ["Amount", 300]);
        for (const [l, n] of [...earn, ...ded]) put([l, 40], [`₹ ${money(n)}`, 300]);
      } else {
        // Names wrap in a narrow box, with the amount beside the first, middle or last line.
        put(["Earnings", 40], ["Amount", 180], ["Deductions", 320], ["Amount", 500]);
        const beside = Math.floor(r() * 3);
        earn.forEach(([l, n], i) => {
          const lines = l.split(" ").reduce<string[]>((o, w) => (o.length && (/^\d+$/.test(o.at(-1)!) || `${o.at(-1)} ${w}`.length <= 14) ? [...o.slice(0, -1), `${o.at(-1)} ${w}`] : [...o, w]), []);
          const at = beside === 0 ? 0 : beside === 1 ? (lines.length - 1) / 2 : lines.length - 1;
          lines.forEach((w, k) => items.push({ str: w, x: 40, y: y - k * 10.4, fontSize: 9, width: w.length * 4.6 }));
          const ay = y - at * 10.4;
          for (const [str, x] of [[money(n), 180], [ded[i]?.[0] ?? "", 320], [ded[i] ? money(ded[i][1]) : "", 500]] as const) if (str) items.push({ str, x, y: ay, fontSize: 9, width: str.length * 4.6 });
          y -= (lines.length - 1) * 10.4 + 20;
        });
        put(["Gross Earnings", 40], [money(gross), 180], ["Total Deductions", 320], [money(off), 500]);
      }
      put([`Net Pay: ${money(gross - off)}`, 40]);
      let got: unknown;
      try {
        const s = readPayslip(items);
        got = { net: s.net, tds: s.tds, b: Object.fromEntries(Object.entries(buckets(s)).map(([k, v]) => [k.toLowerCase(), v])) };
      } catch (e) {
        got = String(e);
      }
      const want = { net: gross - off, tds: ded[2][1], b: Object.fromEntries(fresh.map(([n, , a]) => [`${n.toLowerCase()}*`, a])) };
      const sorted = (o: unknown) => JSON.stringify(o, (_, v) => (v && typeof v === "object" ? Object.fromEntries(Object.entries(v).sort()) : v));
      if (sorted(got) !== sorted(want)) wrong.push(`seed ${seed} layout ${layout}: ${JSON.stringify(earn.slice(3))} got ${sorted(got)}`);
    }
    expect(wrong.length, wrong.slice(0, 12).join("\n")).toBe(0);
  });
});
