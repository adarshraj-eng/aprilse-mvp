// Payslips the way they turn up in the wild: free online templates, small-company Excel exports and payroll
// tools, each naming income tax differently. Printed with Microsoft Edge into tests/fixtures/wild, with the
// true values in truth.json. Also makes photos, a watermarked scan, a password-locked PDF and a nameless file.
// Everyone in them is made up. Run: node scripts/make-wild-payslips.mts   (Windows, needs Edge)
import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { promisify } from "node:util";

const run = promisify(execFile);
const EDGE = "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe";
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const out = path.join(root, "tests", "fixtures", "wild");
const work = mkdtempSync(path.join(tmpdir(), "aprilse-wild-"));
mkdirSync(out, { recursive: true });

type L = [string, number];
type Slip = { id: string; name: string; co: string; month: string; earn: L[]; ded: L[]; tax: L | null; layout: string; css?: string; netLabel?: string; grossLabel?: string; dedLabel?: string };
const sum = (l: L[]) => l.reduce((t, x) => t + x[1], 0);
const inr = (n: number) => n.toLocaleString("en-IN", { minimumFractionDigits: 2 });
const totals = (s: Slip) => {
  const gross = sum(s.earn), tds = s.tax?.[1] ?? 0, ded = sum(s.ded);
  return { gross, tds, ded, net: gross - ded - tds, all: ded + tds };
};
const E3: L[] = [["Basic Salary", 60000], ["House Rent Allowance", 24000], ["Special Allowance", 36000]];
const D2: L[] = [["Provident Fund", 7200], ["Professional Tax", 200]];

const slips: Slip[] = [
  { id: "w01-tax-only", name: "Aarav Kapoor", co: "Northwind Traders Pvt Ltd", month: "October 2026", earn: E3, ded: D2, tax: ["Tax", 6500], layout: "side" },
  { id: "w02-i-tax", name: "Divya Menon", co: "Lotus Retail Limited", month: "November 2026", earn: [["Basic", 70000], ["HRA", 28000], ["Conveyance", 1600], ["Spl. Allowance", 40400]], ded: [["P.F.", 8400], ["P.Tax", 200]], tax: ["I.Tax", 11250], layout: "side" },
  { id: "w03-tds-us192", name: "Kabir Anand", co: "Bluepeak Software LLP", month: "September 2026", earn: [["Basic Pay", 85000], ["HRA", 34000], ["LTA", 7000], ["Special Allowance", 44000]], ded: [["EPF Contribution", 1800], ["Professional Tax", 200]], tax: ["TDS u/s 192", 18900], layout: "stack" },
  { id: "w04-tax-ded-at-source", name: "Ishita Roy", co: "Hooghly Jute Exports Pvt. Ltd.", month: "August 2026", earn: E3, ded: D2, tax: ["Tax Deduction at Source", 6500], layout: "colon" },
  { id: "w05-income-tax-payable", name: "Rohit Shinde", co: "Sahyadri Auto Components Ltd", month: "December 2026", earn: [["Basic + DA", 90000], ["HRA", 36000], ["Other Allow.", 24000]], ded: [["PF @12%", 10800], ["PTAX", 200]], tax: ["Income Tax Payable", 14200], layout: "side" },
  { id: "w06-withholding", name: "Neil D'Souza", co: "Atlas Global Services India Pvt Ltd", month: "October 2026", earn: [["Base Pay", 150000], ["Housing Allowance", 60000], ["Shift Allowance", 5000]], ded: [["Employee PF", 1800], ["Health Insurance", 1250], ["Professional Tax", 200]], tax: ["Withholding Tax", 38750], layout: "us" },
  { id: "w07-salary-tax-units", name: "Pooja Hegde Rao", co: "Kaveri Diagnostics", month: "July 2026", earn: E3, ded: D2, tax: ["Salary Tax", 6500], layout: "serial" },
  { id: "w08-nil-tax", name: "Manoj Yadav", co: "Gomti Traders", month: "December 2026", earn: [["Basic", 18000], ["HRA", 7200], ["Conveyance Allowance", 1600]], ded: [["PF", 2160], ["ESI", 201]], tax: ["Income Tax", 0], layout: "nil" },
  { id: "w09-consolidated", name: "Sneha Pillai", co: "Backwater Tours", month: "November 2026", earn: [["Consolidated Pay", 45000], ["Conveyance", 3000]], ded: [["Professional Tax", 208]], tax: null, layout: "side" },
  { id: "w10-gross-only", name: "Harish Gowda", co: "Cauvery Coffee Works", month: "October 2026", earn: [["Gross Salary", 52000]], ded: [["PF", 1800], ["Professional Tax", 200]], tax: ["TDS", 0], layout: "simple" },
  { id: "w11-no-commas", name: "Tanvi Shah", co: "Sabarmati Chemicals Ltd", month: "December 2026", earn: E3, ded: D2, tax: ["IT", 6500], layout: "plain" },
  { id: "w12-rs-prefix", name: "Yusuf Khan", co: "Charminar Pearls Pvt Ltd", month: "September 2026", earn: E3, ded: D2, tax: ["Inc. Tax", 6500], layout: "rs" },
  { id: "w13-taxes-table", name: "Ritu Bansal", co: "Aravalli Fintech Pvt Ltd", month: "November 2026", earn: [["Basic", 100000], ["HRA", 50000], ["Flexible Benefit Plan", 50000]], ded: [["Provident Fund", 12000]], tax: ["Income Tax (New Regime)", 31250], layout: "taxes" },
  { id: "w14-tax-on-salary", name: "George Mathew", co: "Malabar Spices Company", month: "August 2026", earn: E3, ded: D2, tax: ["Tax on Salary", 6500], layout: "stack" },
  { id: "w15-staggered", name: "Priyanka Das", co: "Brahmaputra Logistics Pvt Ltd", month: "October 2026", earn: E3, ded: D2, tax: ["ITDS", 6500], layout: "stagger" },
  { id: "w16-in-hand", name: "Aditya Joshi", co: "Pinewood Games Studio", month: "December 2026", earn: [["Fixed Pay", 110000], ["Variable Pay", 22000]], ded: [["PF Employee 12%", 1800], ["PT", 200]], tax: ["Tax Recovered", 21400], layout: "side", netLabel: "In Hand Salary" },
  { id: "w17-ytd-first", name: "Meghna Iyer", co: "Coromandel Insurance Brokers Ltd", month: "November 2026", earn: E3, ded: D2, tax: ["Tax Deducted at Source", 6500], layout: "ytd" },
  { id: "w18-one-cell", name: "Sameer Kulkarni", co: "Deccan Printers", month: "July 2026", earn: E3, ded: D2, tax: ["TDS Amount", 6500], layout: "onecell" },
  { id: "w19-dark-header", name: "Nandini Reddy", co: "Golconda Pharma Limited", month: "December 2026", earn: [["Basic", 48000], ["HRA", 19200], ["Medical Allowance", 1250], ["Children Education Allowance", 200], ["City Compensatory Allowance", 3000], ["Special Allowance", 23350]], ded: [["PF", 5760], ["PT", 200], ["Staff Welfare", 100]], tax: ["Income-tax & Cess", 3100], layout: "side", css: "th{background:#123;color:#fff}" },
  { id: "w20-net-below", name: "Arvind Swamy", co: "Vaigai Textiles Mills", month: "September 2026", earn: E3, ded: D2, tax: ["Monthly Tax", 6500], layout: "netbelow" },
  { id: "w21-tax-payable-side", name: "Leela Krishnan", co: "Periyar Rubber Limited", month: "October 2026", earn: E3, ded: D2, tax: ["Net Tax", 6500], layout: "side", grossLabel: "Total Addition", dedLabel: "Total Deduction" },
  { id: "w22-small-type", name: "Vivek Oberoi Singh", co: "Terai Agro Industries", month: "November 2026", earn: E3, ded: D2, tax: ["Tax for the month", 6500], layout: "side", css: "body{font-size:7px}" },
  { id: "w23-odd-tax-name", name: "Farah Siddiqui", co: "Awadh Handicrafts Pvt Ltd", month: "December 2026", earn: E3, ded: D2, tax: ["Govt. Levy", 6500], layout: "side" },
  { id: "w24-spaced", name: "Gaurav Thapa", co: "Kanchenjunga Teas Ltd", month: "August 2026", earn: E3, ded: D2, tax: ["T D S", 6500], layout: "side", css: "td{letter-spacing:.06em}" },
];

const page = (css: string, body: string) => `<!doctype html><meta charset="utf-8"><style>body{font:12px Arial;margin:28px;color:#111}h1{font-size:19px;margin:0}table{width:100%;border-collapse:collapse;margin:12px 0}td,th{border:1px solid #888;padding:5px 7px;text-align:left}.a{text-align:right}.n td{border:0}.b{font-weight:bold}${css}</style>${body}`;
function html(s: Slip): string {
  const t = totals(s);
  const all: L[] = s.tax ? [...s.ded, s.tax] : s.ded;
  const head = `<h1>${s.co}</h1><p><b>Payslip for the month of ${s.month}</b></p><table class="n"><tr><td>Employee Name</td><td>${s.name}</td><td>Employee ID</td><td>EMP-0417</td></tr><tr><td>Designation</td><td>Executive</td><td>PAN</td><td>ABCPX1234Q</td></tr></table>`;
  const net = `<p class="b">${s.netLabel ?? "Net Pay"}: Rs. ${inr(t.net)}</p>`;
  const G = s.grossLabel ?? "Gross Earnings", D = s.dedLabel ?? "Total Deductions";
  const two = (fmt: (n: number) => string) => {
    const n = Math.max(s.earn.length, all.length);
    const rows = Array.from({ length: n }, (_, i) => `<tr><td>${s.earn[i]?.[0] ?? ""}</td><td class="a">${s.earn[i] ? fmt(s.earn[i][1]) : ""}</td><td>${all[i]?.[0] ?? ""}</td><td class="a">${all[i] ? fmt(all[i][1]) : ""}</td></tr>`).join("");
    return `<table><tr><th>Earnings</th><th class="a">Amount</th><th>Deductions</th><th class="a">Amount</th></tr>${rows}<tr class="b"><td>${G}</td><td class="a">${fmt(t.gross)}</td><td>${D}</td><td class="a">${fmt(t.all)}</td></tr></table>`;
  };
  switch (s.layout) {
    case "side": return page(s.css ?? "", head + two(inr) + net);
    case "nil": return page("", head + two((n) => (n ? inr(n) : "-")) + net);
    case "plain": return page("", head + two(String) + `<p class="b">Net Salary ${t.net}</p>`);
    case "rs": return page("", head + two((n) => `Rs. ${inr(n)}`) + net);
    case "stagger": return page("td.a{vertical-align:bottom;padding-top:9px}td{vertical-align:top}", head + two(inr) + net);
    case "stack": {
      const tb = (h: string, l: L[], tl: string, tv: number) => `<table><tr><th>${h}</th><th class="a">Amount (INR)</th></tr>${l.map(([a, b]) => `<tr><td>${a}</td><td class="a">${inr(b)}</td></tr>`).join("")}<tr class="b"><td>${tl}</td><td class="a">${inr(tv)}</td></tr></table>`;
      return page("", head + tb("Earnings", s.earn, "Total Earnings", t.gross) + tb("Deductions", all, "Total Deductions", t.all) + net);
    }
    case "colon": return page("p{margin:5px 0}", head + `<p class="b">Earnings</p>${s.earn.map(([a, b]) => `<p>${a} : ${inr(b)}</p>`).join("")}<p>Gross Salary : ${inr(t.gross)}</p><p class="b">Deductions</p>${all.map(([a, b]) => `<p>${a} : ${inr(b)}</p>`).join("")}<p>Total Deductions : ${inr(t.all)}</p><p>Net Salary : ${inr(t.net)}</p>`);
    case "us": return page("", head + `<table><tr><th>Earnings</th><th class="a">Hours</th><th class="a">Current</th><th class="a">YTD</th></tr>${s.earn.map(([a, b]) => `<tr><td>${a}</td><td class="a">160.00</td><td class="a">${inr(b)}</td><td class="a">${inr(b * 7)}</td></tr>`).join("")}<tr class="b"><td>Gross Pay</td><td></td><td class="a">${inr(t.gross)}</td><td class="a">${inr(t.gross * 7)}</td></tr></table><table><tr><th>Deductions</th><th class="a">Current</th><th class="a">YTD</th></tr>${all.map(([a, b]) => `<tr><td>${a}</td><td class="a">${inr(b)}</td><td class="a">${inr(b * 7)}</td></tr>`).join("")}<tr class="b"><td>Total Deductions</td><td class="a">${inr(t.all)}</td><td class="a">${inr(t.all * 7)}</td></tr></table>` + net);
    case "serial": return page("", head + `<table><tr><th>S.No</th><th>Earnings</th><th class="a">Amount</th></tr>${s.earn.map(([a, b], i) => `<tr><td>${i + 1}</td><td>${a}</td><td class="a">${inr(b)}</td></tr>`).join("")}</table><table><tr><th>S.No</th><th>Deductions</th><th class="a">Amount</th></tr>${all.map(([a, b], i) => `<tr><td>${i + 1}</td><td>${a}</td><td class="a">${inr(b)}</td></tr>`).join("")}</table>` + net);
    case "simple": return page("", head + `<table>${s.earn.map(([a, b]) => `<tr><td>${a}</td><td class="a">${inr(b)}</td></tr>`).join("")}${all.map(([a, b]) => `<tr><td>${a}</td><td class="a">${inr(b)}</td></tr>`).join("")}<tr class="b"><td>Net Pay</td><td class="a">${inr(t.net)}</td></tr></table>`);
    case "taxes": return page("", head + `<table><tr><th>Earnings</th><th class="a">Amount</th></tr>${s.earn.map(([a, b]) => `<tr><td>${a}</td><td class="a">${inr(b)}</td></tr>`).join("")}<tr class="b"><td>Total Earnings (A)</td><td class="a">${inr(t.gross)}</td></tr></table><table><tr><th>Contributions</th><th class="a">Amount</th></tr>${s.ded.map(([a, b]) => `<tr><td>${a}</td><td class="a">${inr(b)}</td></tr>`).join("")}<tr class="b"><td>Total Contributions (B)</td><td class="a">${inr(t.ded)}</td></tr></table><table><tr><th>Taxes &amp; Deductions</th><th class="a">Amount</th></tr><tr><td>${s.tax![0]}</td><td class="a">${inr(s.tax![1])}</td></tr><tr class="b"><td>Total Taxes &amp; Deductions (C)</td><td class="a">${inr(t.tds)}</td></tr></table><p class="b">Net Salary Payable (A - B - C) ${inr(t.net)}</p>`);
    case "ytd": return page("", head + `<table><tr><th>Earnings</th><th class="a">YTD</th><th class="a">Amount</th><th>Deductions</th><th class="a">YTD</th><th class="a">Amount</th></tr>${s.earn.map(([a, b], i) => `<tr><td>${a}</td><td class="a">${inr(b * 8)}</td><td class="a">${inr(b)}</td><td>${all[i]?.[0] ?? ""}</td><td class="a">${all[i] ? inr(all[i][1] * 8) : ""}</td><td class="a">${all[i] ? inr(all[i][1]) : ""}</td></tr>`).join("")}<tr class="b"><td>Gross Earnings</td><td class="a">${inr(t.gross * 8)}</td><td class="a">${inr(t.gross)}</td><td>Total Deductions</td><td class="a">${inr(t.all * 8)}</td><td class="a">${inr(t.all)}</td></tr></table>` + net);
    case "onecell": return page("", head + `<table><tr><th>Earnings</th><th>Deductions</th></tr><tr><td>${s.earn.map(([a, b]) => `${a} ${inr(b)}`).join("<br>")}</td><td>${all.map(([a, b]) => `${a} ${inr(b)}`).join("<br>")}</td></tr></table><p>Gross Earnings ${inr(t.gross)}</p><p>Total Deductions ${inr(t.all)}</p>` + net);
    case "netbelow": return page("", head + two(inr) + `<table class="n"><tr><td class="b">Net Pay</td></tr><tr><td class="b">${inr(t.net)}</td></tr></table>`);
  }
  throw new Error(s.layout);
}

const edge = (args: string[], n: number) => run(EDGE, ["--headless=new", "--disable-gpu", "--no-first-run", `--user-data-dir=${path.join(work, `u${n}`)}`, ...args], { timeout: 60_000 });
const truth: Record<string, unknown> = {};
const jobs: ((worker: number) => Promise<void>)[] = [];
const save = (id: string, h: string) => { const f = path.join(work, `${id}.html`); writeFileSync(f, h, "utf8"); return pathToFileURL(f).href; };
const pdf = (id: string, h: string, file = `${id}.pdf`) => jobs.push(async (w) => { await edge([`--print-to-pdf=${path.join(out, file)}`, "--no-pdf-header-footer", save(id, h)], w); });
for (const s of slips) {
  const t = totals(s);
  truth[`${s.id}.pdf`] = { name: s.name, month: s.month, gross: t.gross, ded: t.ded, tds: t.tds, net: t.net, taxLabel: s.tax?.[0] ?? null };
  pdf(s.id, html(s));
}

// Photos: a clear one, a tilted low-light phone photo, and a small WhatsApp-size screenshot.
const [a, b, c] = [slips[0], slips[2], slips[18]];
const shot = async (w: number, id: string, h: string, size: string, dest: string) => { await edge([`--screenshot=${dest}`, `--window-size=${size}`, "--hide-scrollbars", save(id, h)], w); };
const photo = (id: string, s: Slip, css: string, size: string) => {
  const t = totals(s);
  truth[`${id}.png`] = { name: s.name, month: s.month, gross: t.gross, ded: t.ded, tds: t.tds, net: t.net, photo: true };
  jobs.push((w) => shot(w, id, html({ ...s, css: `${s.css ?? ""}${css}` }).replace("</style>", `</style><style>${css}</style>`), size, path.join(out, `${id}.png`)));
};
photo("x01-photo-clear", a, "", "820,560");
photo("x02-photo-tilted-dim", b, "html{background:#6b5b45}body{background:#d9d2c0;transform:rotate(-4deg) skewX(2deg);filter:contrast(.75) brightness(.8) blur(.45px);padding:18px}", "900,980");
photo("x03-photo-small", c, "body{zoom:.62}", "520,420");

// One job per Edge profile, four at a time.
let next = 0;
await Promise.all(Array.from({ length: 4 }, async (_, w) => { while (next < jobs.length) await jobs[next++](w); }));

// A scan with a watermark line of real text, printed from the clear photo.
{
  const img = readFileSync(path.join(out, "x01-photo-clear.png")).toString("base64");
  const h = `<!doctype html><style>body{margin:0}img{width:100%}p{font:9px Arial;color:#777}</style><img src="data:image/png;base64,${img}"><p>Scanned with CamScanner</p>`;
  await edge([`--print-to-pdf=${path.join(out, "x04-scan-watermark.pdf")}`, "--no-pdf-header-footer", save("x04", h)], 0);
  truth["x04-scan-watermark.pdf"] = { ...(truth["w01-tax-only.pdf"] as object), photo: true };
}

// A password-locked PDF (40-bit RC4, the oldest standard lock), written by hand. Password: ABCPX1234Q
{
  const PAD = Buffer.from("28BF4E5E4E758A4164004E56FFFA01082E2E00B6D0683E802F0CA9FE6453697A", "hex");
  const md5 = (x: Buffer) => createHash("md5").update(x).digest();
  const rc4 = (key: Buffer, data: Buffer) => {
    const S = Array.from({ length: 256 }, (_, i) => i);
    for (let i = 0, j = 0; i < 256; i++) { j = (j + S[i] + key[i % key.length]) & 255; [S[i], S[j]] = [S[j], S[i]]; }
    let i = 0, j = 0;
    return Buffer.from(data.map((v) => { i = (i + 1) & 255; j = (j + S[i]) & 255; [S[i], S[j]] = [S[j], S[i]]; return v ^ S[(S[i] + S[j]) & 255]; }));
  };
  const pw = Buffer.concat([Buffer.from("ABCPX1234Q"), PAD]).subarray(0, 32);
  const id = md5(Buffer.from("aprilse"));
  const O = rc4(md5(pw).subarray(0, 5), pw);
  const P = Buffer.alloc(4); P.writeInt32LE(-44);
  const key = md5(Buffer.concat([pw, O, P, id])).subarray(0, 5);
  const U = rc4(key, PAD);
  const s = slips[0], t = totals(s);
  const line = (x: number, y: number, str: string) => `BT /F1 10 Tf ${x} ${y} Td (${str.replace(/[()\\]/g, "\\$&")}) Tj ET\n`;
  const rows: [string, string][] = [["Employee Name", s.name], ...[...s.earn, ...s.ded, s.tax!].map(([l, n]) => [l, inr(n)] as [string, string]), ["Gross Earnings", inr(t.gross)], ["Total Deductions", inr(t.all)], ["Net Pay", inr(t.net)]];
  const text = Buffer.from(line(50, 780, s.co) + line(50, 760, `Payslip for the month of ${s.month}`) + rows.map(([l, v], i) => line(50, 730 - i * 20, l) + line(320, 730 - i * 20, v)).join(""));
  const enc = rc4(md5(Buffer.concat([key, Buffer.from([4, 0, 0, 0, 0])])).subarray(0, 10), text);
  const objs = [Buffer.from("<</Type/Catalog/Pages 2 0 R>>"), Buffer.from("<</Type/Pages/Kids[3 0 R]/Count 1>>"), Buffer.from("<</Type/Page/Parent 2 0 R/MediaBox[0 0 595 842]/Contents 4 0 R/Resources<</Font<</F1 5 0 R>>>>>>"), Buffer.concat([Buffer.from(`<</Length ${enc.length}>>stream\n`), enc, Buffer.from("\nendstream")]), Buffer.from("<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>"), Buffer.from(`<</Filter/Standard/V 1/R 2/O<${O.toString("hex")}>/U<${U.toString("hex")}>/P -44>>`)];
  const parts = [Buffer.from("%PDF-1.4\n")];
  const at: number[] = [];
  let len = parts[0].length;
  objs.forEach((o, i) => { const x = Buffer.concat([Buffer.from(`${i + 1} 0 obj`), o, Buffer.from("\nendobj\n")]); at.push(len); len += x.length; parts.push(x); });
  parts.push(Buffer.from(`xref\n0 7\n0000000000 65535 f \n${at.map((n) => `${String(n).padStart(10, "0")} 00000 n \n`).join("")}trailer<</Size 7/Root 1 0 R/Encrypt 6 0 R/ID[<${id.toString("hex")}><${id.toString("hex")}>]>>\nstartxref\n${len}\n%%EOF`));
  writeFileSync(path.join(out, "x05-locked.pdf"), Buffer.concat(parts));
  truth["x05-locked.pdf"] = { ...(truth["w01-tax-only.pdf"] as object), password: "ABCPX1234Q" };
}
writeFileSync(path.join(out, "truth.json"), JSON.stringify(truth, null, 1) + "\n", "utf8");
console.log(Object.keys(truth).length, "files");
