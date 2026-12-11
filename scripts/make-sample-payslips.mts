// Prints the sample payslips in lib/samples.ts as PDFs, using Microsoft Edge in headless mode.
// Run: npm run samples   (Windows, needs Edge, which ships with Windows)
// Output: public/samples/<id>.pdf for the app, and a copy in "BSL SalarySe/Sample payslips" to upload by hand.
import { execFileSync } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import JSZip from "jszip";
import { KARAN_OLD, KARAN_OLD_MONTHS, MULTI_MONTHS, SAMPLE_SLIPS, type SampleSlip } from "../lib/samples.ts";

/** ONLY=karan,karan-old-job makes just those files; without it, every sample is made. */
const only = process.env.ONLY?.split(",").map((s) => s.trim());
const wanted = (id: string) => !only || only.includes(id);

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
  if (!wanted(s.id)) continue;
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

const edge = (args: string[]) =>
  execFileSync(EDGE, ["--headless=new", "--disable-gpu", "--no-first-run", `--user-data-dir=${path.join(work, "edge-profile")}`, ...args], {
    stdio: "ignore",
  });
const bySample = (id: string) => SAMPLE_SLIPS.find((s) => s.id === id)!;

/** Several months of one payslip in one PDF, a page each. */
function manyMonths(s: SampleSlip, months: string[], file: string, copyName: string) {
  const pages = months.map((month) => html({ ...s, month }));
  const head = pages[0].slice(0, pages[0].indexOf("<body>"));
  const bodies = pages.map((p) => p.slice(p.indexOf("<body>") + 6, p.indexOf("</body>")));
  const doc = `${head}<body>${bodies.map((b, i) => `<div style="${i < bodies.length - 1 ? "page-break-after: always;" : ""}">${b}</div>`).join("")}</body></html>`;
  const htmlPath = path.join(work, `${file}.html`);
  writeFileSync(htmlPath, doc, "utf8");
  const pdfPath = path.join(outDir, `${file}.pdf`);
  edge(["--no-pdf-header-footer", `--print-to-pdf=${pdfPath}`, pathToFileURL(htmlPath).href]);
  copyFileSync(pdfPath, path.join(copyDir, copyName));
  console.log(`${file}: ${path.relative(root, pdfPath)}`);
}

// 0. Karan's old job, April to September 2026, for "changed jobs this year".
if (wanted("karan-old-job")) manyMonths(KARAN_OLD, KARAN_OLD_MONTHS, "karan-old-job", "Karan Bhatia - old job payslips April to September 2026.pdf");

// 1. Six months in one PDF: Arjun, July to December 2026, one payslip per page.
if (wanted("arjun-6-months")) {
  const pages = MULTI_MONTHS.map((month) => html({ ...bySample("arjun"), month }));
  const head = pages[0].slice(0, pages[0].indexOf("<body>"));
  const bodies = pages.map((p) => p.slice(p.indexOf("<body>") + 6, p.indexOf("</body>")));
  const doc = `${head}<body>${bodies.map((b, i) => `<div style="${i < bodies.length - 1 ? "page-break-after: always;" : ""}">${b}</div>`).join("")}</body></html>`;
  const htmlPath = path.join(work, "arjun-6-months.html");
  writeFileSync(htmlPath, doc, "utf8");
  const pdfPath = path.join(outDir, "arjun-6-months.pdf");
  edge(["--no-pdf-header-footer", `--print-to-pdf=${pdfPath}`, pathToFileURL(htmlPath).href]);
  copyFileSync(pdfPath, path.join(copyDir, "Arjun Mehta - payslips July to December 2026.pdf"));
  console.log(`arjun-6-months: ${path.relative(root, pdfPath)}`);
}

// 2. A photo of a payslip: a screenshot of Riya's, read by the AI like a phone photo.
if (wanted("riya-photo")) {
  const htmlPath = path.join(work, "riya.html");
  const pngPath = path.join(outDir, "riya-photo.png");
  edge(["--hide-scrollbars", "--window-size=860,1120", `--screenshot=${pngPath}`, pathToFileURL(htmlPath).href]);
  copyFileSync(pngPath, path.join(copyDir, "Riya Sharma - payslip photo.png"));
  console.log(`riya-photo: ${path.relative(root, pngPath)}`);
}

// 3. A Word file: Sunita's payslip as .docx, with the pay lines in a table.
if (wanted("sunita-docx")) {
  const s = bySample("sunita");
  const x = (t: string) => esc(t).replace(/"/g, "&quot;");
  const p = (t: string, bold = false) => `<w:p><w:r>${bold ? "<w:rPr><w:b/></w:rPr>" : ""}<w:t xml:space="preserve">${x(t)}</w:t></w:r></w:p>`;
  const tc = (t: string) => `<w:tc><w:p><w:r><w:t xml:space="preserve">${x(t)}</w:t></w:r></w:p></w:tc>`;
  const tr = (...cells: string[]) => `<w:tr>${cells.map(tc).join("")}</w:tr>`;
  const gross = s.earnings.reduce((t, [, a]) => t + a, 0);
  const ded = s.deductions.reduce((t, [, a]) => t + a, 0);
  const rows = Array.from({ length: Math.max(s.earnings.length, s.deductions.length) }, (_, i) => {
    const e = s.earnings[i];
    const d = s.deductions[i];
    return tr(e ? e[0] : "", e ? money(e[1]) : "", d ? d[0] : "", d ? money(d[1]) : "");
  });
  const body = [
    p(s.employer, true),
    p(s.employerPlace),
    p(`Payslip for the month of ${s.month}`, true),
    p(`Employee Name: ${s.name}`),
    p(`Designation: ${s.designation}`),
    p(`Work Location: ${s.location}`),
    p("PAN: XXXXX1234X"),
    p(`Annual Gross Salary: ${money(s.annualGross)}`),
    `<w:tbl><w:tblPr><w:tblW w:w="0" w:type="auto"/></w:tblPr>${tr("Earnings", "Amount (₹)", "Deductions", "Amount (₹)")}${rows.join("")}${tr(
      "Gross Earnings",
      money(gross),
      "Total Deductions",
      money(ded),
    )}</w:tbl>`,
    p(`Net Pay (Take-home): ₹ ${money(gross - ded)}`, true),
    p("Made-up payslip for testing the AprilSe demo. Not a real document."),
  ].join("");
  const zip = new JSZip();
  zip.file(
    "[Content_Types].xml",
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>',
  );
  zip.file(
    "_rels/.rels",
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>',
  );
  zip.file(
    "word/document.xml",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${body}<w:sectPr/></w:body></w:document>`,
  );
  const docxPath = path.join(outDir, "sunita.docx");
  writeFileSync(docxPath, await zip.generateAsync({ type: "nodebuffer" }));
  copyFileSync(docxPath, path.join(copyDir, "Sunita Devi - payslip December 2026.docx"));
  console.log(`sunita.docx: ${path.relative(root, docxPath)}`);
}
