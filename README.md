# AprilSe: a pay and tax coach for salaried employees

A Mesa School of Business BSL (Business Strategy Lab) concept for SalarySe. **This is a student demo, not an official SalarySe product.** All people, companies and payslips in it are made up.

AprilSe reads a payslip, works out the tax with a rules engine, explains it in English or Hindi, and suggests one step. The employee approves; HR acts only where payroll changes.

## What it does

- **Read any payslip file.** PDF, Word (.docx), a photo or a scan; one month or a whole year, in one file or several. PDF and Word text is read in the browser. Photos, scans and layouts the rules can't follow are read by AI (Google Gemini): it only copies labels and amounts, our rules decide what each line is, and the lines must add up to the slip's own totals. PAN, UAN and bank details are never kept, and are masked in any text sent to the AI.
- **Many months.** A file with several payslips is split into months, with a month switcher, a take-home trend, and a year-so-far check of tax cut against tax due.
- **Understand it.** Every line explained, a tax check (is the TDS right, too low, or cut by mistake?), and the full working.
- **Save tax.** All the ways to save on one screen: fix tax cut by mistake, move fuel and phone allowance to SmartPerks, or SmartPerks or employer NPS. Approving sends a mock request to HR.
- **Plan a raise.** A slider shows tax and take-home on a new salary, including the ₹12.75L tax-free line and the zone just above it.
- **Ask.** A chat that answers from your own payslip. Live AI (Google Gemini) only explains the engine's numbers; a number check rejects any amount the engine didn't produce, and pre-written answers take over if the AI is unavailable.

Works on a phone (upright or sideways) and as a desktop dashboard.

## Tax rules

New tax regime, tax year 2026-27: ₹75,000 standard deduction, slabs 0/5/10/15/20/25/30%, the ₹60,000 rebate up to ₹12L taxable income with marginal relief, surcharge with marginal relief, 4% cess, and employer NPS up to 14% of basic within the ₹7.5L retirement cap. All tax maths is in `lib/tax.ts`. **Estimates only; a CA has not reviewed them.**

## Run it

```bash
npm install
npm run dev          # http://localhost:3000
npm test             # 182 tests
npm run samples      # remakes the sample payslips: PDFs, a 6-month PDF, a photo and a Word file (Windows, uses Microsoft Edge)
```

Live AI needs a Google Gemini API key in `.env.local` (never commit it):

```
GEMINI_API_KEY=your-key
```

Without a key, every answer falls back to the pre-written explanations. `/api/health` shows whether a key is set.

## Code map

| Path | What it holds |
|---|---|
| `lib/tax.ts` | Tax rules engine |
| `lib/payslip.ts`, `lib/payslip-pdf.ts` | Payslip reader (positioned text from PDFs) |
| `lib/read-file.ts`, `lib/payslip-many.ts`, `lib/docx.ts` | Any file: PDF, Word, photo; splitting months |
| `lib/ai-read.ts`, `app/api/read` | AI reading of photos, scans and unusual layouts |
| `lib/year.ts` | Year so far across months |
| `lib/payday.ts` | Tax check and the one suggested step |
| `lib/facts.ts`, `lib/ai.ts`, `app/api/*` | AI facts, number check, Gemini routes |
| `lib/answers.ts` | Suggested questions and pre-written answers |
| `components/` | Screens: start, check, home, payslip, save tax, plan, ask |
| `public/samples/` | Sample payslip PDFs |
