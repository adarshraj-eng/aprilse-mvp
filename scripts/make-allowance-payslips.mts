// Payslips with allowances AprilSe has never seen, short forms, wrapped names, payroll codes and Hindi labels, in
// the layouts that make them hard to read. Printed with Microsoft Edge into tests/fixtures/allowances, with the true
// lines in truth.json. Everyone in them is made up. Run: node scripts/make-allowance-payslips.mts   (Windows, needs Edge)
import { execFile } from "node:child_process";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { promisify } from "node:util";

const run = promisify(execFile);
const EDGE = "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe";
const out = path.join(path.resolve(path.dirname(fileURLToPath(import.meta.url)), ".."), "tests", "fixtures", "allowances");
const work = mkdtempSync(path.join(tmpdir(), "aprilse-allow-"));
mkdirSync(out, { recursive: true });

type L = [label: string, amount: number];
/** buckets: the allowance buckets that should be made, in any order; "*" marks one AprilSe has never seen. */
type Slip = { id: string; layout: string; earn: L[]; ded: L[]; tax: L; buckets: Record<string, number>; hindi?: boolean };
const DED: L[] = [["Provident Fund", 7200], ["Professional Tax", 200]];
const TAX: L = ["Income Tax (TDS)", 9100];

const slips: Slip[] = [
  { id: "a01-short-forms", layout: "side", ded: DED, tax: TAX, earn: [["BASIC", 60000], ["H.R.A.", 24000], ["CONV ALLW", 1600], ["MOB. ALLW", 900], ["SPL. ALL", 31000], ["PET CARE ALLW", 2500], ["WFH ALLW", 3000]], buckets: { "Pet care*": 2500, "WFH*": 3000 } },
  { id: "a02-no-headings", layout: "simple", ded: DED, tax: TAX, earn: [["Basic Pay", 60000], ["HRA", 24000], ["Special Allowance", 31000], ["Elder Care", 4000], ["FASTag", 1200], ["Club Membership", 2300]], buckets: { "Elder care*": 4000, "FAS tag*": 1200, "Club membership*": 2300 } },
  { id: "a03-wrapped-middle", layout: "middle", ded: DED, tax: TAX, earn: [["Basic Salary", 60000], ["House Rent Allowance", 24000], ["Special Allowance", 31000], ["Mental Wellness Support Allowance", 1500], ["Childcare and Creche Allowance", 6000]], buckets: { "Mental wellness support*": 1500, "Childcare and creche*": 6000 } },
  { id: "a04-wrapped-top", layout: "top", ded: DED, tax: TAX, earn: [["Basic Salary", 60000], ["House Rent Allowance", 24000], ["Special Allowance", 31000], ["Musical Instrument Allowance", 1500], ["Electric Vehicle Charging Allowance", 2000]], buckets: { "Musical instrument*": 1500 } },
  { id: "a05-wrapped-bottom", layout: "bottom", ded: DED, tax: TAX, earn: [["Basic Salary", 60000], ["House Rent Allowance", 24000], ["Special Allowance", 31000], ["Soft Furnishing Allowance", 1700], ["Pet Insurance Allowance", 900]], buckets: { "Soft furnishing*": 1700, "Pet insurance*": 900 } },
  { id: "a06-codes-ytd", layout: "ytd", ded: DED, tax: TAX, earn: [["1000 Basic", 60000], ["1010 HRA", 24000], ["1020 Spl Allowance", 31000], ["1105 Hobby Allce", 1100], ["E204 - OTT Subscription Allw", 700]], buckets: { "Hobby*": 1100, "OTT subscription*": 700 } },
  { id: "a07-hindi", layout: "hindi", hindi: true, ded: [["भविष्य निधि", 7200], ["व्यावसायिक कर", 200]], tax: ["आयकर", 9100], earn: [["मूल वेतन", 60000], ["मकान किराया भत्ता", 24000], ["विशेष भत्ता", 31000], ["धुलाई भत्ता", 800], ["पालतू देखभाल भत्ता", 1500]], buckets: { "Washing allowance": 800, "पालतू देखभाल*": 1500 } },
  { id: "a08-run-together", layout: "colon", ded: DED, tax: TAX, earn: [["BasicPay", 60000], ["HouseRentAllowance", 24000], ["Special_Allowance", 31000], ["PetCareAllowance", 1400], ["HOME-OFFICE-ALLOWANCE", 2600]], buckets: { "Pet care*": 1400, "Home office*": 2600 } },
  { id: "a09-net-only", layout: "netonly", ded: DED, tax: TAX, earn: [["Basic Pay", 60000], ["HRA", 24000], ["Special Allowance", 31000], ["Carpool", 1800], ["Study Leave Support", 2200]], buckets: { "Carpool*": 1800, "Study leave support*": 2200 } },
  { id: "a10-unpaid-days", layout: "rate", ded: DED, tax: TAX, earn: [["Basic Salary", 54000], ["House Rent Allowance", 21600], ["Special Allowance", 27900], ["Gardening Allowance", 1800], ["Other Allowance (Creche)", 4500]], buckets: { "Gardening*": 2000, "Creche*": 5000 } },
];

const sum = (l: L[]) => l.reduce((t, x) => t + x[1], 0);
const inr = (n: number) => n.toLocaleString("en-IN", { minimumFractionDigits: 2 });
const page = (css: string, body: string) =>
  `<!doctype html><meta charset="utf-8"><style>body{font:12px Arial,"Nirmala UI",sans-serif;margin:28px}table{border-collapse:collapse;width:100%;margin:10px 0}td,th{border:1px solid #bbb;padding:5px 7px;text-align:left}.a{text-align:right}.b td{font-weight:700}h1{font-size:17px}${css}</style>${body}`;

function html(s: Slip): string {
  const all = [...s.ded, s.tax];
  const gross = sum(s.earn), off = sum(all), net = gross - off;
  const [E, D, A, G, T, N] = s.hindi ? ["आय", "कटौतियाँ", "राशि", "कुल आय", "कुल कटौती", "शुद्ध वेतन"] : ["Earnings", "Deductions", "Amount", "Gross Earnings", "Total Deductions", "Net Pay"];
  const head = `<h1>Banyan Foods Private Limited</h1><p><b>Payslip for the month of November 2026</b></p><table><tr><td>Employee Name</td><td>Ira Sample</td><td>Designation</td><td>Executive</td></tr></table>`;
  const side = (width = "") => {
    const rows = Array.from({ length: Math.max(s.earn.length, all.length) }, (_, i) => `<tr><td${width}>${s.earn[i]?.[0] ?? ""}</td><td class="a">${s.earn[i] ? inr(s.earn[i][1]) : ""}</td><td>${all[i]?.[0] ?? ""}</td><td class="a">${all[i] ? inr(all[i][1]) : ""}</td></tr>`).join("");
    return `<table><tr><th>${E}</th><th class="a">${A}</th><th>${D}</th><th class="a">${A}</th></tr>${rows}<tr class="b"><td>${G}</td><td class="a">${inr(gross)}</td><td>${T}</td><td class="a">${inr(off)}</td></tr></table>`;
  };
  const foot = `<p><b>${N}: ₹ ${inr(net)}</b></p>`;
  const plain = (l: L[]) => l.map(([a, b]) => `<tr><td>${a}</td><td class="a">${inr(b)}</td></tr>`).join("");
  switch (s.layout) {
    case "side": case "hindi": return page("", head + side() + foot);
    case "middle": return page("td{vertical-align:middle}", head + side(' style="width:96px"') + foot);
    case "top": return page("td{vertical-align:top}", head + side(' style="width:96px"') + foot);
    case "bottom": return page("td{vertical-align:bottom}", head + side(' style="width:96px"') + foot);
    case "simple": return page("", head + `<table>${plain(s.earn)}<tr class="b"><td>Gross Salary</td><td class="a">${inr(gross)}</td></tr>${plain(all)}<tr class="b"><td>Total Deductions</td><td class="a">${inr(off)}</td></tr></table>` + foot);
    case "netonly": return page("", head + `<table>${plain(s.earn)}${plain(all)}</table>` + foot);
    case "ytd": return page("", head + `<table><tr><th>${E}</th><th class="a">Amount</th><th class="a">YTD</th></tr>${s.earn.map(([a, b]) => `<tr><td>${a}</td><td class="a">${inr(b)}</td><td class="a">${inr(b * 8)}</td></tr>`).join("")}<tr class="b"><td>${G}</td><td class="a">${inr(gross)}</td><td class="a">${inr(gross * 8)}</td></tr></table><table><tr><th>${D}</th><th class="a">Amount</th><th class="a">YTD</th></tr>${all.map(([a, b]) => `<tr><td>${a}</td><td class="a">${inr(b)}</td><td class="a">${inr(b * 8)}</td></tr>`).join("")}<tr class="b"><td>${T}</td><td class="a">${inr(off)}</td><td class="a">${inr(off * 8)}</td></tr></table>` + foot);
    case "colon": return page("p{margin:5px 0}", head + `<p><b>${E}</b></p>${s.earn.map(([a, b]) => `<p>${a} : ${inr(b)}</p>`).join("")}<p>${G} : ${inr(gross)}</p><p><b>${D}</b></p>${all.map(([a, b]) => `<p>${a} : ${inr(b)}</p>`).join("")}<p>${T} : ${inr(off)}</p>` + foot);
    case "rate": return page("", head + `<table><tr><th>${E}</th><th class="a">Full month</th><th class="a">Actual</th></tr>${s.earn.map(([a, b]) => `<tr><td>${a}</td><td class="a">${inr(b / 0.9)}</td><td class="a">${inr(b)}</td></tr>`).join("")}<tr class="b"><td>${G}</td><td class="a">${inr(gross / 0.9)}</td><td class="a">${inr(gross)}</td></tr></table><table><tr><th>${D}</th><th class="a">Amount</th></tr>${plain(all)}<tr class="b"><td>${T}</td><td class="a">${inr(off)}</td></tr></table>` + foot);
  }
  throw new Error(s.layout);
}

let next = 0;
await Promise.all(
  Array.from({ length: 4 }, async (_, w) => {
    while (next < slips.length) {
      const s = slips[next++];
      const f = path.join(work, `${s.id}.html`);
      writeFileSync(f, html(s), "utf8");
      await run(EDGE, ["--headless=new", "--disable-gpu", "--no-first-run", `--user-data-dir=${path.join(work, `u${w}`)}`, `--print-to-pdf=${path.join(out, `${s.id}.pdf`)}`, "--no-pdf-header-footer", pathToFileURL(f).href], { timeout: 60_000 });
    }
  }),
);
writeFileSync(
  path.join(out, "truth.json"),
  JSON.stringify(Object.fromEntries(slips.map((s) => [`${s.id}.pdf`, { earnings: s.earn, gross: sum(s.earn), net: sum(s.earn) - sum(s.ded) - s.tax[1], tds: s.tax[1], buckets: s.buckets }])), null, 1),
  "utf8",
);
console.log(`Made ${slips.length} payslips in ${out}`);
