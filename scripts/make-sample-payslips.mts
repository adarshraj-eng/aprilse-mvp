// Prints the sample payslips in lib/samples.ts as PDFs, using Microsoft Edge in headless mode.
// Run: npm run samples   (Windows, needs Edge, which ships with Windows)
// Output: public/samples/<id>.pdf for the app, and a copy in "BSL SalarySe/Sample payslips" to upload by hand.
import { execFileSync } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { SAMPLE_SLIPS, type SampleSlip } from "../lib/samples.ts";

const EDGE = "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe";
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const outDir = path.join(root, "public", "samples");
const copyDir = path.resolve(root, "..", "Sample payslips");
const work = mkdtempSync(path.join(tmpdir(), "aprilse-slips-"));

const money = (n: number) => n.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

const ONES = ["", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten", "Eleven", "Twelve",
  "Thirteen", "Fourteen", "Fifteen", "Sixteen", "Seventeen", "Eighteen", "Nineteen"];
const TENS = ["", "", "Twenty", "Thirty", "Forty", "Fifty", "Sixty", "Seventy", "Eighty", "Ninety"];
function below100(n: number): string {
  return n < 20 ? ONES[n] : `${TENS[Math.floor(n / 10)]}${n % 10 ? `-${ONES[n % 10]}` : ""}`;
}
function below1000(n: number): string {
  const h = Math.floor(n / 100);
  const r = n % 100;
  return [h ? `${ONES[h]} Hundred` : "", r ? below100(r) : ""].filter(Boolean).join(" ");
}
/** Indian-style amount in words: 1,00,966 → "One Lakh Nine Hundred Sixty-Six". */
function words(n: number): string {
  const parts: string[] = [];
  const crore = Math.floor(n / 1_00_00_000);
  const lakh = Math.floor((n % 1_00_00_000) / 1_00_000);
  const thousand = Math.floor((n % 1_00_000) / 1_000);
  const rest = n % 1_000;
  if (crore) parts.push(`${below1000(crore)} Crore`);
  if (lakh) parts.push(`${below100(lakh)} Lakh`);
  if (thousand) parts.push(`${below100(thousand)} Thousand`);
  if (rest) parts.push(below1000(rest));
  return parts.join(" ") || "Zero";
}

function html(s: SampleSlip): string {
  const gross = s.earnings.reduce((t, [, a]) => t + a, 0);
  const ded = s.deductions.reduce((t, [, a]) => t + a, 0);
  const net = gross - ded;
  if (net !== s.expect.net) throw new Error(`${s.id}: net ${net} does not match expected ${s.expect.net}`);
  const rows = Array.from({ length: Math.max(s.earnings.length, s.deductions.length) }, (_, i) => {
    const e = s.earnings[i];
    const d = s.deductions[i];
    return `<tr><td>${e ? esc(e[0]) : ""}</td><td class="amt">${e ? money(e[1]) : ""}</td><td>${d ? esc(d[0]) : ""}</td><td class="amt">${
      d ? money(d[1]) : ""
    }</td></tr>`;
  }).join("");
  const details: [string, string][] = [
    ["Employee Name", s.name],
    ["Employee ID", s.employeeId],
    ["Designation", s.designation],
    ["Department", s.department],
    ["Work Location", s.location],
    ["Date of Joining", s.joined],
    ["PAN", "XXXXX1234X"],
    ["Bank A/c", "XXXXXX4321"],
    ["Days Paid", "31"],
    ["Annual Gross Salary", money(s.annualGross)],
  ];
  const detailRows = [];
  for (let i = 0; i < details.length; i += 2) {
    const [a, b] = [details[i], details[i + 1]];
    detailRows.push(`<tr><th>${a[0]}</th><td>${esc(a[1])}</td><th>${b[0]}</th><td>${esc(b[1])}</td></tr>`);
  }
  const employer = s.employerContributions?.length
    ? `<table class="pay small"><thead><tr><th>Employer contributions (not part of take-home)</th><th class="amt">Amount (₹)</th></tr></thead><tbody>${s.employerContributions
        .map(([l, a]) => `<tr><td>${esc(l)}</td><td class="amt">${money(a)}</td></tr>`)
        .join("")}</tbody></table>`
    : "";
  return `<!doctype html><html><head><meta charset="utf-8"><title>Payslip ${esc(s.name)} ${esc(s.month)}</title><style>
@page { size: A4; margin: 14mm; }
* { box-sizing: border-box; }
body { font-family: Arial, Helvetica, sans-serif; font-size: 10.5pt; color: #1d1d1d; margin: 0; }
.mark { position: fixed; top: 36%; left: 12%; font-size: 120pt; font-weight: 700; color: rgba(0,0,0,0.045); transform: rotate(-28deg); }
header { display: flex; justify-content: space-between; align-items: flex-end; border-bottom: 2px solid #1f3b57; padding-bottom: 8px; }
.co { font-size: 16pt; font-weight: 700; color: #1f3b57; }
.place { color: #555; margin-top: 2px; }
.title { text-align: right; font-weight: 700; font-size: 11.5pt; }
.tag { display: inline-block; margin-top: 4px; font-size: 8pt; letter-spacing: .08em; color: #a0541b; border: 1px solid #a0541b; padding: 1px 6px; }
table { width: 100%; border-collapse: collapse; margin-top: 12px; }
.details th { text-align: left; font-weight: 400; color: #555; width: 20%; padding: 4px 6px; white-space: nowrap; }
.details td { font-weight: 700; width: 30%; padding: 4px 6px; white-space: nowrap; }
.details { border: 1px solid #ccd5de; }
.pay th { background: #eaf0f5; text-align: left; padding: 6px; border: 1px solid #ccd5de; white-space: nowrap; }
.pay td { padding: 6px; border: 1px solid #ccd5de; }
.pay .amt { text-align: right; width: 18%; }
.pay tfoot td { font-weight: 700; background: #f6f8fa; }
.small { width: 60%; }
.net { margin-top: 12px; border: 2px solid #1f3b57; padding: 8px 10px; display: flex; justify-content: space-between; align-items: baseline; }
.net b { font-size: 13pt; }
.inwords { color: #444; margin-top: 4px; }
.note { margin-top: 12px; padding: 8px 10px; background: #fff7e8; border-left: 3px solid #e8a93a; }
footer { margin-top: 22px; font-size: 8.5pt; color: #666; border-top: 1px solid #ddd; padding-top: 6px; }
</style></head><body>
<div class="mark">SAMPLE</div>
<header><div><div class="co">${esc(s.employer)}</div><div class="place">${esc(s.employerPlace)}</div></div>
<div class="title">Payslip for the month of ${esc(s.month)}<br><span class="tag">SAMPLE · DEMO DATA</span></div></header>
<table class="details"><tbody>${detailRows.join("")}</tbody></table>
<table class="pay"><thead><tr><th>Earnings</th><th class="amt">Amount (₹)</th><th>Deductions</th><th class="amt">Amount (₹)</th></tr></thead>
<tbody>${rows}</tbody>
<tfoot><tr><td>Gross Earnings</td><td class="amt">${money(gross)}</td><td>Total Deductions</td><td class="amt">${money(ded)}</td></tr></tfoot></table>
<div class="net"><span>Net Pay (Take-home)</span><b>₹ ${money(net)}</b></div>
<div class="inwords">Rupees ${words(net)} Only</div>
${employer}
${s.note ? `<div class="note">${esc(s.note)}</div>` : ""}
<footer>Made-up payslip for testing the AprilSe demo (Mesa BSL concept for SalarySe). The people and companies are invented; this is not a real document.
PAN and bank details are dummies.</footer>
</body></html>`;
}

mkdirSync(outDir, { recursive: true });
mkdirSync(copyDir, { recursive: true });
for (const s of SAMPLE_SLIPS) {
  const htmlPath = path.join(work, `${s.id}.html`);
  writeFileSync(htmlPath, html(s), "utf8");
  const pdfPath = path.join(outDir, `${s.id}.pdf`);
  execFileSync(EDGE, [
    "--headless=new",
    "--disable-gpu",
    "--no-first-run",
    `--user-data-dir=${path.join(work, "edge-profile")}`,
    "--no-pdf-header-footer",
    `--print-to-pdf=${pdfPath}`,
    pathToFileURL(htmlPath).href,
  ], { stdio: "ignore" });
  copyFileSync(pdfPath, path.join(copyDir, `${s.name} - payslip ${s.month}.pdf`));
  console.log(`${s.id}: ${path.relative(root, pdfPath)}`);
}
