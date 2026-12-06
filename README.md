# AprilSe: a pay and tax coach for salaried employees

A Mesa School of Business BSL (Business Strategy Lab) concept for SalarySe. **This is a student demo, not an official SalarySe product.** All people, companies and payslips in it are made up.

AprilSe reads a payslip, works out the tax with a rules engine, explains it in English or Hindi, and suggests one step. The employee approves; HR acts only where payroll changes.

## What it does

- **Read a payslip.** Upload a payslip PDF or pick one of six sample payslips. The PDF is read in the browser and never uploaded. PAN and bank details are skipped.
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
npm test             # 168 tests
npm run samples      # reprints the sample payslip PDFs (Windows, uses Microsoft Edge)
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
| `lib/payslip.ts`, `lib/payslip-pdf.ts` | Payslip PDF reader |
| `lib/payday.ts` | Tax check and the one suggested step |
| `lib/facts.ts`, `lib/ai.ts`, `app/api/*` | AI facts, number check, Gemini routes |
| `lib/answers.ts` | Suggested questions and pre-written answers |
| `components/` | Screens: start, check, home, payslip, save tax, plan, ask |
| `public/samples/` | Sample payslip PDFs |
