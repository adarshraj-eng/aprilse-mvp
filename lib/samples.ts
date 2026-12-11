// Sample payslips for testing AprilSe. Made-up people and companies, not real documents.
// scripts/make-sample-payslips.mts prints each one as a PDF into public/samples/,
// and tests/payslip.test.ts checks that the payslip reader gets these numbers back.

export type SampleSlip = {
  id: string;
  /** What the sample tests, for the sample list. */
  title: string;
  employer: string;
  employerPlace: string;
  name: string;
  employeeId: string;
  designation: string;
  department: string;
  location: string;
  joined: string;
  month: string;
  annualGross: number;
  earnings: [label: string, amount: number][];
  /** Includes the income tax (TDS) line. */
  deductions: [label: string, amount: number][];
  /** Shown on the slip but not paid to the employee. */
  employerContributions?: [label: string, amount: number][];
  note?: string;
  /** The answers the reader should find. */
  expect: { tds: number; net: number; raise?: { newAnnualGross: number; from: string } };
};

export const SAMPLE_SLIPS: SampleSlip[] = [
  {
    id: "riya",
    title: "Software engineer, ₹11.4L, raise coming in April",
    employer: "Tarangini Softworks Pvt. Ltd.",
    employerPlace: "Bengaluru, Karnataka",
    name: "Riya Sharma",
    employeeId: "TS10234",
    designation: "Software Engineer",
    department: "Engineering",
    location: "Bengaluru",
    joined: "12 Jul 2023",
    month: "December 2026",
    annualGross: 11_40_000,
    earnings: [
      ["Basic Pay", 47_500],
      ["House Rent Allowance", 19_000],
      ["Special Allowance", 28_500],
    ],
    deductions: [
      ["Provident Fund (PF)", 5_700],
      ["Professional Tax", 200],
      ["Income Tax (TDS)", 0],
    ],
    employerContributions: [["Employer PF", 5_700]],
    note: "Appraisal: your revised annual gross salary from April 2027 is ₹13,50,000.",
    expect: { tds: 0, net: 89_100, raise: { newAnnualGross: 13_50_000, from: "April 2027" } },
  },
  {
    id: "sunita",
    title: "Staff nurse, ₹2.4L, PF and ESIC",
    employer: "Sevadham Care Hospital",
    employerPlace: "New Delhi, Delhi",
    name: "Sunita Devi",
    employeeId: "SCH-2291",
    designation: "Staff Nurse",
    department: "Nursing",
    location: "New Delhi",
    joined: "3 Mar 2021",
    month: "December 2026",
    annualGross: 2_40_000,
    earnings: [
      ["Basic Pay", 12_000],
      ["House Rent Allowance", 4_800],
      ["Other Allowance", 3_200],
    ],
    deductions: [
      ["Provident Fund (PF)", 1_440],
      ["ESIC", 150],
      ["Income Tax (TDS)", 0],
    ],
    expect: { tds: 0, net: 18_410 },
  },
  {
    id: "arjun",
    title: "Team lead, ₹13L, fuel and phone allowance taxed",
    employer: "Tarangini Softworks Pvt. Ltd.",
    employerPlace: "Gurugram, Haryana",
    name: "Arjun Mehta",
    employeeId: "TS08817",
    designation: "Team Lead",
    department: "Delivery",
    location: "Gurugram",
    joined: "1 Jun 2019",
    month: "December 2026",
    annualGross: 13_00_000,
    earnings: [
      ["Basic Pay", 43_333],
      ["House Rent Allowance", 21_667],
      ["Special Allowance", 39_833],
      ["Fuel Allowance", 2_000],
      ["Phone Allowance", 1_500],
    ],
    deductions: [
      ["Provident Fund (PF)", 5_200],
      ["Income Tax (TDS)", 2_167],
    ],
    employerContributions: [["Employer PF", 5_200]],
    expect: { tds: 2_167, net: 1_00_966 },
  },
  {
    id: "neha",
    title: "Support executive, ₹7.2L, tax cut by mistake",
    employer: "Bluepeak Support Services",
    employerPlace: "Pune, Maharashtra",
    name: "Neha Kulkarni",
    employeeId: "BP-5530",
    designation: "Customer Success Executive",
    department: "Customer Success",
    location: "Pune",
    joined: "18 Jan 2024",
    month: "December 2026",
    annualGross: 7_20_000,
    earnings: [
      ["Basic Pay", 24_000],
      ["House Rent Allowance", 12_000],
      ["Special Allowance", 24_000],
    ],
    deductions: [
      ["Provident Fund (PF)", 2_880],
      ["Professional Tax", 200],
      ["Income Tax (TDS)", 1_500],
    ],
    expect: { tds: 1_500, net: 55_420 },
  },
  {
    id: "farhan",
    title: "Senior consultant, ₹18L, too little tax cut",
    employer: "Quillon Analytics Pvt. Ltd.",
    employerPlace: "Hyderabad, Telangana",
    name: "Farhan Ali",
    employeeId: "QA-0412",
    designation: "Senior Consultant",
    department: "Analytics",
    location: "Hyderabad",
    joined: "2 Feb 2022",
    month: "December 2026",
    annualGross: 18_00_000,
    earnings: [
      ["Basic Pay", 60_000],
      ["House Rent Allowance", 30_000],
      ["Special Allowance", 60_000],
    ],
    deductions: [
      ["Provident Fund (PF)", 7_200],
      ["Professional Tax", 200],
      ["Income Tax (TDS)", 9_000],
    ],
    expect: { tds: 9_000, net: 1_33_600 },
  },
  {
    id: "meera",
    title: "Data analyst, ₹13.4L, just past the tax-free line",
    employer: "Tarangini Softworks Pvt. Ltd.",
    employerPlace: "Chennai, Tamil Nadu",
    name: "Meera Nair",
    employeeId: "TS11902",
    designation: "Data Analyst",
    department: "Analytics",
    location: "Chennai",
    joined: "9 Aug 2022",
    month: "December 2026",
    annualGross: 13_40_000,
    earnings: [
      ["Basic Pay", 44_667],
      ["House Rent Allowance", 22_333],
      ["Special Allowance", 44_667],
    ],
    deductions: [
      ["Provident Fund (PF)", 5_360],
      ["Income Tax (TDS)", 5_633],
    ],
    employerContributions: [["Employer PF", 5_360]],
    expect: { tds: 5_633, net: 1_00_674 },
  },
  {
    // Changed jobs in October. The new employer sees only October to March (₹9.6L, under the ₹12.75L
    // tax-free line), so it cuts no tax, though with the old job's ₹8.4L the year is ₹18L.
    id: "karan",
    title: "Product manager, joined in October, no tax cut",
    employer: "Nilgiri Fintech Pvt. Ltd.",
    employerPlace: "Mumbai, Maharashtra",
    name: "Karan Bhatia",
    employeeId: "NF-2610",
    designation: "Product Manager",
    department: "Product",
    location: "Mumbai",
    joined: "1 Oct 2026",
    month: "December 2026",
    annualGross: 19_20_000,
    earnings: [
      ["Basic Pay", 64_000],
      ["House Rent Allowance", 32_000],
      ["Special Allowance", 64_000],
    ],
    deductions: [
      ["Provident Fund (PF)", 7_680],
      ["Professional Tax", 200],
      ["Income Tax (TDS)", 0],
    ],
    employerContributions: [["Employer PF", 7_680]],
    expect: { tds: 0, net: 1_52_120 },
  },
];

/** Karan's old job, April to September 2026, six payslips in one PDF: the sample for "changed jobs this year". */
export const KARAN_OLD: SampleSlip = {
  id: "karan-old-job",
  title: "Karan's old job, April to September 2026",
  employer: "Kaveri Retail Tech Pvt. Ltd.",
  employerPlace: "Bengaluru, Karnataka",
  name: "Karan Bhatia",
  employeeId: "KR-1187",
  designation: "Associate Product Manager",
  department: "Product",
  location: "Bengaluru",
  joined: "15 Jul 2023",
  month: "April 2026",
  annualGross: 16_80_000,
  earnings: [
    ["Basic Pay", 56_000],
    ["House Rent Allowance", 28_000],
    ["Special Allowance", 56_000],
  ],
  deductions: [
    ["Provident Fund (PF)", 6_720],
    ["Professional Tax", 200],
    ["Income Tax (TDS)", 10_487],
  ],
  employerContributions: [["Employer PF", 6_720]],
  expect: { tds: 10_487, net: 1_22_593 },
};
export const KARAN_OLD_MONTHS = ["April 2026", "May 2026", "June 2026", "July 2026", "August 2026", "September 2026"];

/** The months in the multi-month sample: Arjun's payslip for July to December 2026 in one PDF. */
export const MULTI_MONTHS = ["July 2026", "August 2026", "September 2026", "October 2026", "November 2026", "December 2026"];

export type SampleFile = { file: string; title: string; mime: string };

/** Every sample on the start screen: the six single payslips plus one file of each other kind. */
export const SAMPLE_FILES: SampleFile[] = [
  ...SAMPLE_SLIPS.slice(0, 3).map((s) => ({ file: `${s.id}.pdf`, title: s.title, mime: "application/pdf" })),
  { file: "arjun-6-months.pdf", title: "Team lead, 6 months in one PDF", mime: "application/pdf" },
  {
    file: "sunita.docx",
    title: "Staff nurse, a Word file",
    mime: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  },
  { file: "riya-photo.png", title: "Software engineer, a photo of the payslip (read by AI)", mime: "image/png" },
  ...SAMPLE_SLIPS.slice(3).map((s) => ({ file: `${s.id}.pdf`, title: s.title, mime: "application/pdf" })),
];

/**
 * The five hardest test payslips (tests/fixtures/hard, made by scripts/make-hard-payslips.mts), offered
 * on the start screen so anyone can try them. tests/hard.test.ts checks every number read from them.
 */
export const HARD_SAMPLE_FILES: (SampleFile & { fixture: string })[] = [
  { file: "hard-engineer-rsu.pdf", fixture: "h01-tech-rsu-worksheet.pdf", title: "Principal engineer: RSUs, arrears, unpaid days, 2-page tax worksheet", mime: "application/pdf" },
  { file: "hard-joiner-12b.pdf", fixture: "h06-joiner-reimbursements.pdf", title: "Joined mid-month: reimbursements, old job's pay printed (Form 12B)", mime: "application/pdf" },
  { file: "hard-cfo-crore.pdf", fixture: "h05-cfo-crore.pdf", title: "CFO on ₹1.6 crore: ESOP, surcharge, negative take-home", mime: "application/pdf" },
  { file: "hard-govt-two-pages.pdf", fixture: "h08-govt-two-pages.pdf", title: "Government officer: 2 pages, DA on TA, NPS 14%, CGHS", mime: "application/pdf" },
  { file: "hard-mill-two-months.pdf", fixture: "h02-mill-two-months.pdf", title: 'Textile mill: 2 months in one file, "/-" and bracketed amounts', mime: "application/pdf" },
];
