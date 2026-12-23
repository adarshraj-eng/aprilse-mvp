# AprilSe: a pay and tax coach for salaried employees

A Mesa School of Business BSL (Business Strategy Lab) concept for SalarySe. **This is a student demo, not an official SalarySe product.** All people, companies and payslips in it are made up.

AprilSe reads a payslip, works out the tax with a rules engine, explains it in English, Hindi or 8 more Indian languages, and suggests one step. The employee approves; HR acts only where payroll changes.

## What it does

- **Read any payslip file.** PDF, Word (.docx), a photo or a scan; one month or a whole year, in one file or several. PDF and Word text is read in the browser. Photos, scans and layouts the rules can't follow are read by AI (Google Gemini): it only copies labels and amounts, our rules decide what each line is, and the lines must add up to the slip's own totals. PAN, UAN and bank details are never kept, and are masked in any text sent to the AI.
- **Many months.** A file with several payslips is split into months, with a month switcher, a take-home trend, and a year-so-far check of tax cut against tax due.
- **Understand it.** Every line explained, a tax check (is the TDS right, too low, or cut by mistake?), and the full working.
- **Save tax.** All the ways to save on one screen: fix tax cut by mistake, move fuel and phone allowance to SmartPerks, or SmartPerks or employer NPS. Approving sends a mock request to HR.
- **Plan a raise.** A slider shows tax and take-home on a new salary, including the ₹12.75L tax-free line and the zone just above it.
- **For you.** After "Looks right", a full-screen hook shows the tax you can save, then settles into the header chip. The For you ring starts empty and fills as you pick SalarySe benefits; the tax bars and FD growth follow your picks.
- **Ask.** A chat that answers from your own payslip. Live AI (Google Gemini) explains the engine's numbers and checks general tax rules with Google Search, showing its sources. A number check rejects any amount that isn't from the engine, your own words, the tax rules or a cited source; pre-written answers take over if the AI is unavailable. You can attach a screenshot or PDF.
- **Talk to a CA.** A four-step demo flow: say what the problem is, pick a time, agree to share, and get a one-page case brief (printable as PDF) so the call starts at the fix.
- **Languages.** English and Hindi are written in the code. Bengali, Marathi, Tamil, Telugu, Kannada, Gujarati, Malayalam and Punjabi come from dictionaries in `public/i18n/`, applied to the page as it draws; the AI replies in the language picked.

Works on a phone (upright or sideways) and as a desktop dashboard.

## Tax rules

New tax regime, tax year 2026-27: ₹75,000 standard deduction, slabs 0/5/10/15/20/25/30%, the ₹60,000 rebate up to ₹12L taxable income with marginal relief, surcharge with marginal relief, 4% cess, and employer NPS up to 14% of basic within the ₹7.5L retirement cap. All tax maths is in `lib/tax.ts`. **Estimates only; a CA has not reviewed them.**

## Run it

```bash
npm install
npm run dev          # http://localhost:3000
npm test             # about 700 tests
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
| `lib/labels.ts`, `lib/found.ts` | Spells out shortened allowance names; makes a bucket for any new allowance |
| `lib/smartperks.ts` | What SmartPerks can save: one figure for every screen |
| `lib/rulebook.ts` | 60 sourced tax rules behind Ask (no screen of its own) |
| `lib/year.ts` | Year so far across months |
| `lib/payday.ts` | Tax check and the one suggested step |
| `lib/facts.ts`, `lib/ai.ts`, `app/api/*` | AI facts, number check, Gemini routes |
| `lib/answers.ts` | Suggested questions and pre-written answers |
| `components/` | Screens: start, check, home, payslip, save tax, plan, ask |
| `public/samples/` | Sample payslip PDFs |
| `lib/hook.ts`, `components/Hook.tsx` | The savings hook after a payslip is confirmed |
| `lib/ca-brief.ts`, `components/CaFlow.tsx` | Talk to a CA flow and the case brief |
| `lib/langs.ts`, `lib/i18n.ts`, `components/Translator.tsx`, `public/i18n/` | Languages and translation |

### Adding or changing text in the 8 extra languages

New English text shows in English until it is in the dictionaries. To find it:

1. `HARVEST=1 npx vitest run tests/harvest.i18n.test.tsx` writes every English text the screens show to `scripts/i18n-keys.json`. For the header, chat and CA flow, run the app with `localStorage.setItem("aprilse-harvest","1")`, click through, and read `window.__aprilseKeys` in the console.
2. Add translations to `public/i18n/<code>.json` (numbers, amounts, months and names are `{0}`, `{1}`…).
3. `python scripts/i18n-check.py scripts/i18n-keys.json public/i18n/<code>.json` checks every key and placeholder.
