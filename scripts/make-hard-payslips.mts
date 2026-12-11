// The hardest payslips we could think of, printed as PDFs with Microsoft Edge, with the true values
// for each in tests/fixtures/hard/truth.json. Each one piles up real Indian payroll complications:
// full-month vs actual columns with an arrears column and YTD, unpaid leave, RSU/ESOP perquisites and
// their non-cash recovery, separate cess and surcharge lines, an income tax worksheet full of annual
// figures (80C, HRA exemption, previous employer), employer NPS routed through salary, reimbursements
// paid outside salary, monthly statutory bonus, VDA, Hindi labels, "/-" and bracketed negative amounts,
// mid-month joining, government pay (DA on TA, CGEGIS, licence fee), two months in one file,
// a payslip that runs onto a second page, and a layout only the AI can read.
// Run: node scripts/make-hard-payslips.mts   (Windows, needs Edge)
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const EDGE = "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe";
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const outDir = path.join(root, "tests", "fixtures", "hard");
const work = mkdtempSync(path.join(tmpdir(), "aprilse-hard-"));
mkdirSync(outDir, { recursive: true });

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const r2 = (n: number) => Math.round(n * 100) / 100;
/** Indian grouping with paise: 1,02,903.23 */
const inr = (n: number) => (n < 0 ? "-" : "") + Math.abs(n).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
/** "28,500/-" style, whole rupees. */
const slash = (n: number) => (n < 0 ? `(${Math.abs(n).toLocaleString("en-IN")}.00)` : `${n.toLocaleString("en-IN")}/-`);
const whole = (n: number) => Math.round(n).toLocaleString("en-IN");

/** One pay line. rate: full-month amount when the slip prints one. oneOff: paid this month only. */
type Earn = { label: string; amount: number; rate?: number; arrears?: number; ytd?: number; oneOff?: boolean; taxFree?: boolean };
type Ded = { label: string; amount: number; ytd?: number; tax?: boolean };
type Truth = {
  id: string;
  name: string;
  employer: string;
  month: string;
  grossMonthly: number;
  deductions: number;
  tds: number;
  net: number;
  annualGross: number;
  employerNps: number;
  joined: string | null;
  regime: "old" | "new" | null;
  oneOff: number;
  /** Path for the rules reader: "device", or "ai" when only the AI can follow the layout. */
  via: "device" | "ai";
};

/** The true values for one payslip, worked out from its lines the way a careful person would. */
function truthOf(base: Omit<Truth, "grossMonthly" | "deductions" | "tds" | "net" | "annualGross" | "oneOff">, earn: Earn[], ded: Ded[], extra = 0): Truth {
  const paid = (e: Earn) => e.amount + (e.arrears ?? 0);
  const grossMonthly = r2(earn.reduce((t, e) => t + paid(e), 0));
  const deductions = r2(ded.filter((d) => !d.tax).reduce((t, d) => t + d.amount, 0));
  const tds = r2(ded.filter((d) => d.tax).reduce((t, d) => t + d.amount, 0));
  // The year: full-month pay × 12, plus this month's one-offs once (bonus, arrears, perquisites,
  // and the unpaid-leave shortfall). Tax-free reimbursements are not salary.
  const taxed = earn.filter((e) => !e.taxFree);
  const regular = taxed.filter((e) => !e.oneOff).reduce((t, e) => t + (e.rate ?? e.amount), 0);
  const once =
    taxed.filter((e) => e.oneOff).reduce((t, e) => t + paid(e), 0) +
    taxed.filter((e) => !e.oneOff).reduce((t, e) => t + (e.amount - (e.rate ?? e.amount)) + (e.arrears ?? 0), 0) +
    extra;
  return {
    ...base,
    grossMonthly,
    deductions,
    tds,
    net: r2(grossMonthly - deductions - tds),
    annualGross: Math.round(regular * 12 + once),
    oneOff: r2(once),
  };
}

const CSS = `@page { size: A4; margin: 12mm; }
* { box-sizing: border-box; }
body { font-family: Arial, Helvetica, sans-serif; font-size: 9.5pt; color: #1d1d1d; margin: 0; }
h1 { font-size: 15pt; margin: 0; color: #12355b; }
h2 { font-size: 10.5pt; margin: 14px 0 4px; color: #12355b; }
.sub { color: #555; }
.title { font-weight: 700; font-size: 11pt; margin-top: 6px; }
table { width: 100%; border-collapse: collapse; margin-top: 6px; }
th, td { border: 1px solid #c9d3dd; padding: 4px 6px; text-align: left; vertical-align: top; }
th { background: #e9eff5; white-space: nowrap; }
td.a, th.a { text-align: right; white-space: nowrap; }
.kv td { border: none; padding: 2px 6px; }
.kv td:nth-child(odd) { color: #555; white-space: nowrap; }
.kv td:nth-child(even) { font-weight: 700; }
.net { margin-top: 10px; border: 2px solid #12355b; padding: 6px 10px; font-weight: 700; }
.foot { margin-top: 16px; font-size: 7.5pt; color: #777; }
.mark { position: fixed; top: 40%; left: 15%; font-size: 110pt; color: rgba(0,0,0,0.04); transform: rotate(-25deg); }`;

const page = (body: string) =>
  `<!doctype html><html><head><meta charset="utf-8"><style>${CSS}</style></head><body><div class="mark">SAMPLE</div>${body}
<p class="foot">Made-up payslip for testing AprilSe (Mesa BSL concept for SalarySe). People and companies are invented; PAN, UAN and bank numbers are dummies.</p></body></html>`;

const kv = (pairs: [string, string][], perRow = 3) => {
  const rows: string[] = [];
  for (let i = 0; i < pairs.length; i += perRow)
    rows.push(`<tr>${pairs.slice(i, i + perRow).map(([k, v]) => `<td>${esc(k)}</td><td>${esc(v)}</td>`).join("")}</tr>`);
  return `<table class="kv">${rows.join("")}</table>`;
};

function pdf(file: string, html: string) {
  const htmlPath = path.join(work, `${file}.html`);
  writeFileSync(htmlPath, html, "utf8");
  execFileSync(EDGE, [
    "--headless=new",
    "--disable-gpu",
    "--no-first-run",
    `--user-data-dir=${path.join(work, "edge")}`,
    "--no-pdf-header-footer",
    `--print-to-pdf=${path.join(outDir, `${file}.pdf`)}`,
    pathToFileURL(htmlPath).href,
  ], { stdio: "ignore" });
  console.log(file);
}

const truth: Record<string, Truth[]> = {};

// ── H01 · Tech company, Keka/greytHR style ──────────────────────────────────────────────────────
// Full month | Actual | Arrears | YTD columns, 2 days unpaid leave, hike arrears, retention bonus,
// RSU perquisite and its non-cash recovery, cess on its own line, an income tax worksheet with annual
// figures, a leave table, employer contributions with employer NPS.
{
  const days = 31;
  const paid = 29;
  const pro = (rate: number) => r2((rate * paid) / days);
  const earn: Earn[] = [
    { label: "Basic Salary", rate: 1_10_000, amount: pro(1_10_000), arrears: 15_000, ytd: 9_12_903.23 },
    { label: "House Rent Allowance", rate: 55_000, amount: pro(55_000), arrears: 7_500, ytd: 4_56_451.61 },
    { label: "Special Allowance", rate: 72_450, amount: pro(72_450), ytd: 6_19_825.81 },
    { label: "Leave Travel Allowance", rate: 8_000, amount: pro(8_000), ytd: 67_483.87 },
    { label: "Shift Allowance", amount: 4_800, ytd: 33_600 },
    { label: "Overtime (6.5 hrs)", amount: 3_250, ytd: 12_250 },
    { label: "Retention Bonus", amount: 1_00_000, ytd: 1_00_000, oneOff: true },
    { label: "Spot Award", amount: 5_000, ytd: 15_000, oneOff: true },
    { label: "RSU Perquisite (vest 15-Dec-2026)", amount: 3_84_000, ytd: 7_68_000, oneOff: true },
  ];
  const ded: Ded[] = [
    { label: "EPF Employee Contribution", amount: 12_348, ytd: 1_08_948 },
    { label: "Voluntary PF (VPF)", amount: 5_000, ytd: 45_000 },
    { label: "NPS Employee Contribution", amount: 11_000, ytd: 99_000 },
    { label: "Professional Tax", amount: 200, ytd: 1_800 },
    { label: "Income Tax", amount: 1_42_310, ytd: 4_10_640, tax: true },
    { label: "Health & Education Cess", amount: 5_692, ytd: 16_426, tax: true },
    { label: "RSU Perquisite Recovery", amount: 3_84_000, ytd: 7_68_000 },
    { label: "Salary Advance Recovery", amount: 10_000, ytd: 30_000 },
    { label: "Group Mediclaim Top-up", amount: 1_250, ytd: 11_250 },
    { label: "Labour Welfare Fund", amount: 50, ytd: 50 },
    { label: "Cafeteria", amount: 1_830, ytd: 14_210 },
  ];
  const t = truthOf(
    { id: "h01-tech-rsu-worksheet", name: "Siddharth Rao Kulkarni", employer: "Nimbus Cloudworks Private Limited", month: "December 2026", employerNps: 15_400, joined: "2022-03-14", regime: "new", via: "device" },
    earn,
    ded,
  );
  const gross = t.grossMonthly;
  const dedAll = r2(t.deductions + t.tds);
  const body = `
<h1>Nimbus Cloudworks Private Limited</h1>
<div class="sub">Embassy Tech Village, Outer Ring Road, Bengaluru 560103 · CIN U72900KA2015PTC012345</div>
<div class="title">Salary Slip for Dec-2026 (Pay Period 01-Dec-2026 to 31-Dec-2026)</div>
${kv([
  ["Employee Name", t.name], ["Employee Code", "NCW-004512"], ["Designation", "Principal Engineer, Platform"],
  ["Department", "Engineering"], ["Location", "Bengaluru"], ["Date of Joining", "14-Mar-2022"],
  ["PAN", "ABCPK1234F"], ["UAN", "100987654321"], ["Bank A/c No.", "XXXXXXXX7788"],
  ["Days in Month", String(days)], ["Paid Days", String(paid)], ["LOP Days", "2"],
  ["Tax Regime", "New Regime (Sec 115BAC)"], ["PF No.", "KN/BNG/0012345/000/0004512"], ["Grade", "E5"],
])}
<table><thead><tr><th>Earnings</th><th class="a">Full Month</th><th class="a">Actual</th><th class="a">Arrears</th><th class="a">YTD</th></tr></thead><tbody>
${earn.map((e) => `<tr><td>${esc(e.label)}</td><td class="a">${e.rate ? inr(e.rate) : ""}</td><td class="a">${inr(e.amount)}</td><td class="a">${e.arrears ? inr(e.arrears) : ""}</td><td class="a">${inr(e.ytd!)}</td></tr>`).join("")}
<tr><td><b>Gross Earnings</b></td><td class="a"></td><td class="a"><b>${inr(gross)}</b></td><td class="a"></td><td class="a"></td></tr></tbody></table>
<table><thead><tr><th>Deductions</th><th class="a">Current Month</th><th class="a">YTD</th></tr></thead><tbody>
${ded.map((d) => `<tr><td>${esc(d.label)}</td><td class="a">${inr(d.amount)}</td><td class="a">${inr(d.ytd!)}</td></tr>`).join("")}
<tr><td><b>Total Deductions</b></td><td class="a"><b>${inr(dedAll)}</b></td><td class="a"></td></tr></tbody></table>
<div class="net">Net Pay: ₹ ${inr(t.net)}</div>
<h2>Employer Contributions (not part of gross)</h2>
<table><thead><tr><th>Component</th><th class="a">Amount</th></tr></thead><tbody>
<tr><td>Employer PF Contribution</td><td class="a">${inr(12_348)}</td></tr>
<tr><td>Employer NPS Contribution u/s 80CCD(2)</td><td class="a">${inr(15_400)}</td></tr>
<tr><td>Gratuity Provision</td><td class="a">${inr(5_288)}</td></tr></tbody></table>
<h2>Income Tax Computation (Annual, projected)</h2>
<table><tbody>
<tr><td>Gross Salary</td><td class="a">${inr(41_21_000)}</td></tr>
<tr><td>Add: Perquisites u/s 17(2)</td><td class="a">${inr(7_68_000)}</td></tr>
<tr><td>Previous Employer Salary</td><td class="a">${inr(0)}</td></tr>
<tr><td>Less: Standard Deduction u/s 16(ia)</td><td class="a">${inr(75_000)}</td></tr>
<tr><td>Less: Employer NPS u/s 80CCD(2)</td><td class="a">${inr(1_84_800)}</td></tr>
<tr><td>Taxable Income</td><td class="a">${inr(46_29_200)}</td></tr>
<tr><td>Tax on Total Income</td><td class="a">${inr(9_88_760)}</td></tr>
<tr><td>Health and Education Cess @ 4%</td><td class="a">${inr(39_550)}</td></tr>
<tr><td>Total Tax Payable</td><td class="a">${inr(10_28_310)}</td></tr>
<tr><td>Tax Deducted till Nov-2026</td><td class="a">${inr(2_79_064)}</td></tr>
<tr><td>Balance Tax for the Year</td><td class="a">${inr(7_49_246)}</td></tr>
<tr><td>Basic Salary (annual projection)</td><td class="a">${inr(13_10_903)}</td></tr>
<tr><td>Professional Tax (annual)</td><td class="a">${inr(2_400)}</td></tr></tbody></table>
<h2>Leave Balance</h2>
<table><thead><tr><th>Leave Type</th><th class="a">Opening</th><th class="a">Availed</th><th class="a">Closing</th></tr></thead><tbody>
<tr><td>Privilege Leave</td><td class="a">18.5</td><td class="a">2</td><td class="a">16.5</td></tr>
<tr><td>Casual Leave</td><td class="a">7</td><td class="a">0</td><td class="a">7</td></tr>
<tr><td>Sick Leave</td><td class="a">6</td><td class="a">0</td><td class="a">6</td></tr></tbody></table>`;
  pdf("h01-tech-rsu-worksheet", page(body));
  truth["h01-tech-rsu-worksheet.pdf"] = [t];
}

// ── H02 · Textile mill, two months in one PDF ───────────────────────────────────────────────────
// Amounts written "28,500/-", a bracketed negative (excess HRA taken back), DA arrears and leave
// encashment in December, loan EMI and society deductions, name in capitals with "MR.", the month
// written "NOV-2026" on one page and "12/2026" on the other.
{
  const name = "MR. VENKATA SUBRAMANIAN R";
  const common: Earn[] = [
    { label: "Basic", amount: 28_500 },
    { label: "Dearness Allowance", amount: 9_120 },
    { label: "H.R.A.", amount: 14_250 },
    { label: "Conveyance Allowance", amount: 1_600 },
    { label: "Medical Allowance", amount: 1_250 },
    { label: "Washing Allowance", amount: 500 },
  ];
  const months: { month: string; heading: string; earn: Earn[]; ded: Ded[] }[] = [
    {
      month: "November 2026",
      heading: "Pay Slip for the Month of NOV-2026",
      earn: [...common, { label: "Overtime", amount: 2_340 }, { label: "Less: Excess HRA paid in Oct", amount: -1_500, oneOff: true }],
      ded: [
        { label: "Provident Fund", amount: 4_514 },
        { label: "Prof. Tax", amount: 200 },
        { label: "T.D.S.", amount: 0, tax: true },
        { label: "Housing Loan EMI", amount: 3_000 },
        { label: "Society Contribution", amount: 500 },
        { label: "Canteen", amount: 640 },
      ],
    },
    {
      month: "December 2026",
      heading: "Salary Statement · Month: 12/2026",
      earn: [
        ...common,
        { label: "Overtime", amount: 1_170 },
        { label: "DA Arrears (Jul-Nov)", amount: 4_560, oneOff: true },
        { label: "Leave Encashment", amount: 9_500, oneOff: true },
      ],
      ded: [
        { label: "Provident Fund", amount: 4_514 },
        { label: "Prof. Tax", amount: 200 },
        { label: "T.D.S.", amount: 0, tax: true },
        { label: "Housing Loan EMI", amount: 3_000 },
        { label: "Society Contribution", amount: 500 },
        { label: "Canteen", amount: 720 },
        { label: "L.W.F.", amount: 12 },
      ],
    },
  ];
  const pages: string[] = [];
  truth["h02-mill-two-months.pdf"] = [];
  for (const m of months) {
    const t = truthOf({ id: "h02-mill-two-months", name: "Venkata Subramanian R", employer: "Shree Ganesh Textiles Ltd.", month: m.month, employerNps: 0, joined: "2009-07-01", regime: "new", via: "device" }, m.earn, m.ded);
    truth["h02-mill-two-months.pdf"].push(t);
    const n = Math.max(m.earn.length, m.ded.length);
    const rows = Array.from({ length: n }, (_, i) => {
      const e = m.earn[i];
      const d = m.ded[i];
      return `<tr><td>${e ? esc(e.label) : ""}</td><td class="a">${e ? slash(e.amount) : ""}</td><td>${d ? esc(d.label) : ""}</td><td class="a">${d ? slash(d.amount) : ""}</td></tr>`;
    }).join("");
    pages.push(`<div style="page-break-after: always">
<h1>Shree Ganesh Textiles Ltd.</h1><div class="sub">Plot 14, MIDC Bhiwandi, Thane, Maharashtra 421302</div>
<div class="title">${esc(m.heading)}</div>
${kv([["Employee Name", name], ["Emp. No.", "SGT/1187"], ["Designation", "Shift Supervisor"], ["Department", "Weaving"], ["Location", "Bhiwandi"], ["D.O.J.", "01/07/2009"], ["Tax Scheme", "NEW"], ["Days Paid", "30"], ["UAN", "100456789012"]])}
<table><thead><tr><th>Earnings</th><th class="a">Amount (Rs.)</th><th>Deductions</th><th class="a">Amount (Rs.)</th></tr></thead><tbody>${rows}
<tr><td><b>Gross Earnings</b></td><td class="a"><b>${slash(t.grossMonthly)}</b></td><td><b>Total Deductions</b></td><td class="a"><b>${slash(t.deductions + t.tds)}</b></td></tr></tbody></table>
<div class="net">Net Salary Payable: Rs. ${slash(t.net)}</div></div>`);
  }
  pdf("h02-mill-two-months", page(pages.join("")));
}

// ── H03 · Auto parts factory worker, Hindi and English ──────────────────────────────────────────
// Rate | Earned columns, 4 days unpaid leave, VDA, monthly statutory bonus and attendance bonus
// (regular, not one-off), overtime hours, night shift, ESIC, canteen, advance recovery, whole rupees,
// no TDS line at all.
{
  const pro = (rate: number) => Math.round((rate * 26) / 30);
  const earn: Earn[] = [
    { label: "मूल वेतन (Basic)", rate: 9_800, amount: pro(9_800) },
    { label: "परिवर्तनीय महँगाई भत्ता (VDA)", rate: 4_200, amount: pro(4_200) },
    { label: "मकान किराया भत्ता (HRA)", rate: 1_500, amount: pro(1_500) },
    { label: "Statutory Bonus", rate: 1_166, amount: pro(1_166) },
    { label: "Attendance Bonus", rate: 500, amount: 0 },
    { label: "Night Shift Allowance", rate: 600, amount: pro(600) },
    { label: "ओवरटाइम (Overtime 14 hrs)", amount: 2_184 },
  ];
  const ded: Ded[] = [
    { label: "भविष्य निधि (PF)", amount: 1_456 },
    { label: "ई.एस.आई. (ESIC)", amount: 0 },
    { label: "व्यवसाय कर (Prof. Tax)", amount: 200 },
    { label: "कैंटीन (Canteen)", amount: 480 },
    { label: "अग्रिम वसूली (Advance Recovery)", amount: 1_000 },
  ];
  const gross = earn.reduce((s, e) => s + e.amount, 0);
  ded[1].amount = Math.ceil(gross * 0.0075);
  const t = truthOf({ id: "h03-factory-hindi", name: "Ramesh Kumar Yadav", employer: "Sri Balaji Auto Components Pvt. Ltd.", month: "November 2026", employerNps: 0, joined: "2021-08-02", regime: null, via: "device" }, earn, ded);
  const n = Math.max(earn.length, ded.length);
  const rows = Array.from({ length: n }, (_, i) => {
    const e = earn[i];
    const d = ded[i];
    return `<tr><td>${e ? esc(e.label) : ""}</td><td class="a">${e?.rate ? whole(e.rate) : ""}</td><td class="a">${e ? whole(e.amount) : ""}</td><td>${d ? esc(d.label) : ""}</td><td class="a">${d ? whole(d.amount) : ""}</td></tr>`;
  }).join("");
  const body = `
<h1>श्री बालाजी ऑटो कम्पोनेंट्स प्रा. लि. / Sri Balaji Auto Components Pvt. Ltd.</h1>
<div class="sub">Gat No. 112, Chakan Industrial Area, Pune 410501</div>
<div class="title">वेतन पर्ची / Pay Slip — नवंबर / November 2026</div>
${kv([["कर्मचारी का नाम / Employee Name", t.name], ["टोकन नं. / Token No.", "T-2231"], ["पद / Designation", "Machine Operator"], ["विभाग / Department", "Press Shop"], ["स्थान / Location", "Chakan, Pune"], ["Date of Joining", "02.08.2021"], ["कुल दिन / Total Days", "30"], ["उपस्थित दिन / Paid Days", "26"], ["ESIC No.", "3112345678"]])}
<table><thead><tr><th>आय / Earnings</th><th class="a">Rate</th><th class="a">Earned</th><th>कटौती / Deductions</th><th class="a">Amount</th></tr></thead><tbody>${rows}
<tr><td><b>कुल आय / Gross Earnings</b></td><td class="a"></td><td class="a"><b>${whole(t.grossMonthly)}</b></td><td><b>कुल कटौती / Total Deductions</b></td><td class="a"><b>${whole(t.deductions)}</b></td></tr></tbody></table>
<div class="net">शुद्ध वेतन / Net Pay: ₹ ${whole(t.net)}</div>`;
  pdf("h03-factory-hindi", page(body));
  truth["h03-factory-hindi.pdf"] = [t];
}

// ── H04 · Small CA firm: label above amount, stacked. Only the AI can follow it. ───────────────
{
  const earn: Earn[] = [
    { label: "Basic Salary", amount: 22_000 },
    { label: "House Rent Allowance", amount: 8_800 },
    { label: "Special Allowance", amount: 5_200 },
  ];
  const ded: Ded[] = [
    { label: "Provident Fund", amount: 1_800 },
    { label: "Income Tax", amount: 0, tax: true },
  ];
  const t = truthOf({ id: "h04-stacked-ai", name: "Pooja Verma", employer: "Verma & Sons Chartered Accountants", month: "October 2026", employerNps: 0, joined: null, regime: null, via: "ai" }, earn, ded);
  const block = (l: string, a: number) => `<div style="margin:6px 0 10px"><div style="color:#555">${esc(l)}</div><div style="font-weight:700;font-size:12pt">₹${inr(a)}</div></div>`;
  const body = `
<h1>Verma &amp; Sons Chartered Accountants</h1><div class="sub">Hazratganj, Lucknow</div>
<div class="title">Payslip · October 2026</div>
<p>Pooja Verma · Audit Assistant · Lucknow</p>
<div style="display:flex;gap:60px"><div><h2>Earnings</h2>${earn.map((e) => block(e.label, e.amount)).join("")}${block("Total Earnings", t.grossMonthly)}</div>
<div><h2>Deductions</h2>${ded.map((d) => block(d.label, d.amount)).join("")}${block("Total Deductions", t.deductions + t.tds)}</div></div>
<div class="net">Take-home ₹${inr(t.net)}</div>`;
  pdf("h04-stacked-ai", page(body));
  truth["h04-stacked-ai.pdf"] = [t];
}

// ── H05 · CFO earning over ₹1 crore ─────────────────────────────────────────────────────────────
// Employer NPS routed through salary (an earning and a matching deduction), car and loan
// perquisites, a ₹42 lakh ESOP perquisite and its recovery, surcharge and cess as separate lines,
// crore-sized amounts, a title in the name.
{
  const earn: Earn[] = [
    { label: "Basic Pay", amount: 4_50_000 },
    { label: "HRA", amount: 2_25_000 },
    { label: "Special Allowance", amount: 3_12_500 },
    { label: "Employer NPS Contribution", amount: 63_000 },
    { label: "Perquisite - Motor Car (Rule 3)", amount: 2_400 },
    { label: "Perquisite - Interest Free Loan", amount: 1_850 },
    { label: "ESOP Perquisite (exercise 12-Dec-2026)", amount: 42_00_000, oneOff: true },
  ];
  const ded: Ded[] = [
    { label: "EPF", amount: 1_800 },
    { label: "Employer NPS Contribution", amount: 63_000 },
    { label: "NPS - Employee", amount: 45_000 },
    { label: "Income Tax", amount: 15_26_910, tax: true },
    { label: "Surcharge", amount: 2_29_037, tax: true },
    { label: "Health & Education Cess", amount: 70_238, tax: true },
    { label: "ESOP Perquisite Recovery", amount: 42_00_000 },
    { label: "Perquisite Recovery - Car & Loan", amount: 4_250 },
  ];
  // The employer NPS earning and its deduction cancel out; the year's salary leaves it out.
  const t0 = truthOf({ id: "h05-cfo-crore", name: "Meenakshi Sundaram", employer: "Aurora Fintech Solutions LLP", month: "December 2026", employerNps: 63_000, joined: "2019-04-01", regime: "new", via: "device" }, earn.filter((e) => !/Employer NPS/.test(e.label)), ded.filter((d) => !/Employer NPS/.test(d.label)));
  const t = { ...t0 };
  const gross = earn.reduce((s, e) => s + e.amount, 0);
  const dedAll = ded.reduce((s, d) => s + d.amount, 0);
  const body = `
<h1>Aurora Fintech Solutions LLP</h1><div class="sub">DLF Cyber City, Phase II, Gurugram, Haryana 122002</div>
<div class="title">Payslip for the month of December 2026</div>
${kv([["Employee Name", "Dr. Meenakshi Sundaram"], ["Employee ID", "AFS-0007"], ["Designation", "Chief Financial Officer"], ["Location", "Gurugram"], ["Date of Joining", "1st April 2019"], ["Regime", "New"]])}
<table><thead><tr><th>Description</th><th class="a">Amount</th><th class="a">YTD</th></tr></thead><tbody>
${earn.map((e) => `<tr><td>${esc(e.label)}</td><td class="a">₹ ${inr(e.amount)}</td><td class="a">₹ ${inr(e.oneOff ? e.amount : e.amount * 9)}</td></tr>`).join("")}
<tr><td><b>Total Earnings</b></td><td class="a"><b>₹ ${inr(gross)}</b></td><td class="a"></td></tr></tbody></table>
<table><thead><tr><th>Deductions</th><th class="a">Amount</th><th class="a">YTD</th></tr></thead><tbody>
${ded.map((d) => `<tr><td>${esc(d.label)}</td><td class="a">₹ ${inr(d.amount)}</td><td class="a">₹ ${inr(d.amount * 3)}</td></tr>`).join("")}
<tr><td><b>Total Deductions</b></td><td class="a"><b>₹ ${inr(dedAll)}</b></td><td class="a"></td></tr></tbody></table>
<div class="net">Net Pay ₹ ${inr(gross - dedAll)}</div>`;
  if (Math.abs(gross - dedAll - t.net) > 0.01) throw new Error("h05 net mismatch");
  pdf("h05-cfo-crore", page(body));
  truth["h05-cfo-crore.pdf"] = [t];
}

// ── H06 · Mid-month joiner with reimbursements and a previous employer ──────────────────────────
// Joined 18 Nov, 13 of 30 days paid, joining bonus and notice-period buyout, meal card and fuel
// and phone reimbursements in a separate tax-free section added to net pay, previous employer's
// income and TDS printed for the tax worksheet.
{
  const pro = (rate: number) => r2((rate * 13) / 30);
  const earn: Earn[] = [
    { label: "Basic", rate: 60_000, amount: pro(60_000) },
    { label: "HRA", rate: 30_000, amount: pro(30_000) },
    { label: "Flexible Benefit Plan", rate: 25_000, amount: pro(25_000) },
    { label: "Joining Bonus", amount: 75_000, oneOff: true },
    { label: "Notice Period Buyout", amount: 1_20_000, oneOff: true },
  ];
  const reimb: Earn[] = [
    { label: "Fuel Reimbursement", amount: 3_000, taxFree: true },
    { label: "Telephone Reimbursement", amount: 1_200, taxFree: true },
  ];
  const ded: Ded[] = [
    { label: "Provident Fund", amount: 3_120 },
    { label: "Professional Tax", amount: 200 },
    { label: "Meal Card (Pluxee)", amount: 2_200 },
    { label: "TDS", amount: 31_460, tax: true },
  ];
  const t = truthOf({ id: "h06-joiner-reimbursements", name: "Ananya Chatterjee", employer: "Brightpath Analytics India Pvt Ltd", month: "November 2026", employerNps: 0, joined: "2026-11-18", regime: "new", via: "device" }, [...earn, ...reimb], ded);
  const salaryGross = earn.reduce((s, e) => s + e.amount, 0);
  const reimbTotal = reimb.reduce((s, e) => s + e.amount, 0);
  const n = Math.max(earn.length, ded.length);
  const rows = Array.from({ length: n }, (_, i) => {
    const e = earn[i];
    const d = ded[i];
    return `<tr><td>${e ? esc(e.label) : ""}</td><td class="a">${e ? inr(e.amount) : ""}</td><td>${d ? esc(d.label) : ""}</td><td class="a">${d ? inr(d.amount) : ""}</td></tr>`;
  }).join("");
  const body = `
<h1>Brightpath Analytics India Pvt Ltd</h1><div class="sub">Salt Lake Sector V, Kolkata 700091</div>
<div class="title">Payslip for the month of November 2026</div>
${kv([["Employee Name", t.name], ["Employee No", "BPA-2290"], ["Designation", "Senior Data Scientist"], ["Location", "Kolkata"], ["Date of Joining", "18 Nov 2026"], ["Paid Days", "13"], ["Days in Month", "30"], ["Tax Regime", "New"], ["PAN", "AQCPC5555K"]])}
<table><thead><tr><th>Earnings</th><th class="a">Amount</th><th>Deductions</th><th class="a">Amount</th></tr></thead><tbody>${rows}
<tr><td><b>Gross Earnings</b></td><td class="a"><b>${inr(salaryGross)}</b></td><td><b>Total Deductions</b></td><td class="a"><b>${inr(t.deductions + t.tds)}</b></td></tr></tbody></table>
<h2>Reimbursements (tax-free, against bills)</h2>
<table><thead><tr><th>Reimbursements</th><th class="a">Amount</th></tr></thead><tbody>
${reimb.map((e) => `<tr><td>${esc(e.label)}</td><td class="a">${inr(e.amount)}</td></tr>`).join("")}
<tr><td><b>Total Reimbursements</b></td><td class="a"><b>${inr(reimbTotal)}</b></td></tr></tbody></table>
<div class="net">Net Pay (Salary + Reimbursements − Deductions): ₹ ${inr(t.net)}</div>
<h2>Income from Previous Employer (Form 12B)</h2>
<table><tbody><tr><td>Previous Employer</td><td>Kaveri Infotech Pvt Ltd</td></tr>
<tr><td>Salary from Previous Employer</td><td class="a">${inr(11_40_000)}</td></tr>
<tr><td>TDS by Previous Employer</td><td class="a">${inr(98_200)}</td></tr>
<tr><td>PT by Previous Employer</td><td class="a">${inr(1_400)}</td></tr></tbody></table>`;
  pdf("h06-joiner-reimbursements", page(body));
  truth["h06-joiner-reimbursements.pdf"] = [t];
}

// ── H07 · Old regime, with a full Chapter VI-A worksheet ────────────────────────────────────────
// HRA exemption u/s 10(13A), 80C, 80D, 24(b) home-loan interest and other annual figures sit right
// under the pay table, most with words like "deduction" and "allowance" in them.
{
  const earn: Earn[] = [
    { label: "Basic Salary", amount: 52_000 },
    { label: "House Rent Allowance", amount: 26_000 },
    { label: "Children Education Allowance", amount: 200 },
    { label: "Special Allowance", amount: 31_800 },
  ];
  const ded: Ded[] = [
    { label: "Provident Fund", amount: 6_240 },
    { label: "Professional Tax", amount: 200 },
    { label: "Income Tax", amount: 8_950, tax: true },
    { label: "Group Term Life Insurance", amount: 310 },
  ];
  const t = truthOf({ id: "h07-old-regime-worksheet", name: "Harpreet Kaur Sandhu", employer: "Punjab Agro Exports Limited", month: "October 2026", employerNps: 0, joined: "2016-01-11", regime: "old", via: "device" }, earn, ded);
  const n = Math.max(earn.length, ded.length);
  const rows = Array.from({ length: n }, (_, i) => {
    const e = earn[i];
    const d = ded[i];
    return `<tr><td>${e ? esc(e.label) : ""}</td><td class="a">${e ? inr(e.amount) : ""}</td><td>${d ? esc(d.label) : ""}</td><td class="a">${d ? inr(d.amount) : ""}</td></tr>`;
  }).join("");
  const ws: [string, number][] = [
    ["Gross Salary", 13_18_000],
    ["Less: HRA Exemption u/s 10(13A)", 1_44_000],
    ["Less: Children Education Allowance exemption", 2_400],
    ["Less: Standard Deduction", 50_000],
    ["Less: Professional Tax", 2_400],
    ["Income from House Property (24b interest)", -2_00_000],
    ["Deduction u/s 80C (PF, LIC, ELSS)", 1_50_000],
    ["Deduction u/s 80D (Mediclaim)", 25_000],
    ["Deduction u/s 80CCD(1B) NPS", 50_000],
    ["Total Chapter VI-A Deductions", 2_25_000],
    ["Net Taxable Income", 6_94_200],
    ["Tax Payable incl. Cess", 1_07_400],
    ["Tax Deducted So Far", 53_700],
  ];
  const body = `
<h1>Punjab Agro Exports Limited</h1><div class="sub">Focal Point, Ludhiana, Punjab 141010</div>
<div class="title">Pay Slip for October, 2026</div>
${kv([["Name", t.name], ["Emp Code", "PAE-1120"], ["Designation", "Export Manager"], ["Location", "Ludhiana"], ["DOJ", "11/01/2016"], ["Tax Regime Opted", "Old Regime"]])}
<table><thead><tr><th>Earnings</th><th class="a">Amount</th><th>Deductions</th><th class="a">Amount</th></tr></thead><tbody>${rows}
<tr><td><b>Total Earnings</b></td><td class="a"><b>${inr(t.grossMonthly)}</b></td><td><b>Total Deductions</b></td><td class="a"><b>${inr(t.deductions + t.tds)}</b></td></tr></tbody></table>
<div class="net">Net Pay ${inr(t.net)}</div>
<h2>Tax Worksheet for FY 2026-27 (Old Regime)</h2>
<table><tbody>${ws.map(([l, a]) => `<tr><td>${esc(l)}</td><td class="a">${a < 0 ? `(${inr(-a)})` : inr(a)}</td></tr>`).join("")}</tbody></table>`;
  pdf("h07-old-regime-worksheet", page(body));
  truth["h07-old-regime-worksheet.pdf"] = [t];
}

// ── H08 · Government employee (7th CPC), long enough to run onto a second page ──────────────────
// DA at 55%, Transport Allowance and DA on TA, NPS Tier-I with the government's 14% shown as an
// earning and a deduction, CGHS, CGEGIS, licence fee for quarters, income tax and cess, and a long
// list of recoveries that pushes the deductions and net pay onto page 2.
{
  const earn: Earn[] = [
    { label: "Basic Pay", amount: 78_800 },
    { label: "Dearness Allowance", amount: 43_340 },
    { label: "House Rent Allowance", amount: 0 },
    { label: "Transport Allowance", amount: 7_200 },
    { label: "DA on TA", amount: 3_960 },
    { label: "Govt. Contribution NPS (14%)", amount: 17_100 },
    { label: "Special Duty Allowance", amount: 9_850 },
    { label: "Hard Area Allowance", amount: 7_880 },
  ];
  const ded: Ded[] = [
    { label: "NPS Tier-I Employee (10%)", amount: 12_214 },
    { label: "NPS Govt. Contribution (14%)", amount: 17_100 },
    { label: "CGHS", amount: 1_000 },
    { label: "CGEGIS", amount: 60 },
    { label: "Licence Fee", amount: 1_320 },
    { label: "Water Charges", amount: 140 },
    { label: "Electricity Charges", amount: 2_310 },
    { label: "HBA Recovery", amount: 8_000 },
    { label: "HBA Interest", amount: 0 },
    { label: "Computer Advance", amount: 1_500 },
    { label: "Income Tax", amount: 11_540, tax: true },
    { label: "Education Cess", amount: 462, tax: true },
  ];
  const t = truthOf(
    { id: "h08-govt-two-pages", name: "Suresh Chandra Mishra", employer: "Office of the Principal Accountant General (A&E)", month: "December 2026", employerNps: 17_100, joined: "2011-09-05", regime: null, via: "device" },
    earn.filter((e) => !/Govt\. Contribution/.test(e.label)),
    ded.filter((d) => !/Govt\. Contribution/.test(d.label)),
  );
  const gross = earn.reduce((s, e) => s + e.amount, 0);
  const dedAll = ded.reduce((s, d) => s + d.amount, 0);
  const pad = Array.from({ length: 26 }, (_, i) => `<tr><td>Remark ${i + 1}</td><td>Nil</td></tr>`).join("");
  const body = `
<h1>Office of the Principal Accountant General (A&amp;E)</h1><div class="sub">Government of India · Prayagraj, Uttar Pradesh</div>
<div class="title">Pay Slip for the month of December, 2026</div>
${kv([["Name", t.name], ["GPF/PRAN No.", "110012345678"], ["Designation", "Senior Accounts Officer"], ["Pay Level", "Level 10"], ["Station", "Prayagraj"], ["Date of Joining", "05-09-2011"]])}
<table><thead><tr><th>Earnings</th><th class="a">Amount (₹)</th></tr></thead><tbody>
${earn.map((e) => `<tr><td>${esc(e.label)}</td><td class="a">${inr(e.amount)}</td></tr>`).join("")}
<tr><td><b>Gross Pay</b></td><td class="a"><b>${inr(gross)}</b></td></tr></tbody></table>
<h2>Service remarks</h2><table><tbody>${pad}</tbody></table>
<table><thead><tr><th>Deductions</th><th class="a">Amount (₹)</th></tr></thead><tbody>
${ded.map((d) => `<tr><td>${esc(d.label)}</td><td class="a">${inr(d.amount)}</td></tr>`).join("")}
<tr><td><b>Total Deductions</b></td><td class="a"><b>${inr(dedAll)}</b></td></tr></tbody></table>
<div class="net">Net Amount Payable ₹ ${inr(gross - dedAll)}</div>`;
  if (Math.abs(gross - dedAll - t.net) > 0.01) throw new Error("h08 net mismatch");
  pdf("h08-govt-two-pages", page(body));
  truth["h08-govt-two-pages.pdf"] = [t];
}

writeFileSync(path.join(outDir, "truth.json"), JSON.stringify(truth, null, 1) + "\n", "utf8");
console.log("truth.json");
