// Builds scripts/i18n-keys.json: every English text the screens show, as translation keys.
// Runs only with HARVEST=1 (npx cross-env not needed: set HARVEST=1 in the shell).
import { readFileSync, writeFileSync } from "node:fs";
import { Leaving, type LeavingStart } from "@/components/Leaving";
import { Passport } from "@/components/Passport";
import { Switch, SwitchBanner } from "@/components/Switch";
import { KARAN_OLD, KARAN_OLD_MONTHS } from "@/lib/samples";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, it } from "vitest";
import { Buckets } from "@/components/Buckets";
import { ForYou } from "@/components/ForYou";
import { Home } from "@/components/Home";
import { Hook } from "@/components/Hook";
import { Library } from "@/components/Library";
import { Nps } from "@/components/Nps";
import { Payday } from "@/components/Payday";
import { Perks } from "@/components/Perks";
import { Raise } from "@/components/Raise";
import { Regime, RegimeScreen } from "@/components/Regime";
import { Review, YearCard } from "@/components/Review";
import { Save } from "@/components/Save";
import { DashboardCard, Start } from "@/components/Start";
import { Year } from "@/components/Year";
import { bucketsFor, demoSpent } from "@/lib/buckets";
import { hookFor } from "@/lib/hook";
import { hasWords, keyOf, MONTHS } from "@/lib/i18n";
import { paydaySummary } from "@/lib/payday";
import { sampleRead, samplePersona } from "@/lib/sample-persona";
import { SAMPLE_SLIPS } from "@/lib/samples";
import { yearSoFar } from "@/lib/year";

const run = process.env.HARVEST === "1";
const noop = () => {};
const decode = (s: string) => s.replace(/&#x27;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&#x2F;/g, "/");

describe.runIf(run)("harvest i18n keys", () => {
  it("collects every English text", () => {
    const keys = new Set<string>(MONTHS);
    const names = SAMPLE_SLIPS.flatMap((s) => [s.name ?? "", ...(s.name ?? "").split(" ")]).filter(Boolean);
    const add = (raw: string) => {
      const s = decode(raw).trim();
      if (s && hasWords(s)) keys.add(keyOf(s, names).key);
    };
    const harvest = (el: React.ReactElement) => {
      const html = renderToStaticMarkup(el);
      for (const m of html.matchAll(/(?:aria-label|placeholder|title|alt)="([^"]*)"/g)) add(m[1]);
      for (const part of html.replace(/<!-- -->/g, "\u0000").split(/<[^>]+>|\u0000/)) add(part);
    };
    for (const s of SAMPLE_SLIPS) {
      const p = samplePersona(s.id);
      const summary = paydaySummary(p);
      const plan = bucketsFor(p);
      const spent = plan.kind === "slip" || plan.kind === "suggested" ? demoSpent(plan.buckets) : {};
      const year = yearSoFar([p.slip], p.slip);
      harvest(<ForYou persona={p} lang="en" go={noop} />);
      harvest(<Home persona={p} summary={summary} lang="en" go={noop} />);
      harvest(<Year persona={p} summary={summary} months={[p.slip]} year={year} lang="en" go={noop} add={null} />);
      harvest(<RegimeScreen persona={p} lang="en" onAsk={noop} />);
      harvest(<Home persona={p} summary={summary} lang="en" go={noop} sent={{ text: { en: "Asked HR", hi: "" }, ref: "APR-1042" }} />);
      harvest(<Payday persona={p} summary={summary} lang="en" go={noop} />);
      for (const salary of [p.annualGross, p.raise?.newAnnualGross ?? p.annualGross * 1.2])
        harvest(<Save persona={p} summary={summary} lang="en" salary={salary} setSalary={noop} sent={null} onSent={noop} go={noop} onAsk={noop} buckets={plan} spent={spent} soFar={{ months: 6, amount: 21000 }} />);
      for (const salary of [p.annualGross, Math.round(p.annualGross * 1.1), 1_300_000, p.annualGross * 1.6])
        harvest(<Raise persona={p} lang="en" salary={salary} setSalary={noop} onCut={noop} onAsk={noop} />);
      harvest(<Regime persona={p} lang="en" />);
      for (const stage of ["compare", "review", "sent", "payslip"] as const)
        for (const choice of ["perks", "npsMin", "npsMax"] as const)
          for (const salary of [p.annualGross, p.raise?.newAnnualGross ?? 1_500_000])
            harvest(<Nps persona={p} lang="en" salary={salary} initialStage={stage} initialChoice={choice} />);
      harvest(<Perks persona={p} lang="en" />);
      harvest(<Perks persona={p} lang="en" initialDone />);
      harvest(<Buckets plan={plan} spent={spent} month={p.month} soFar={{ months: 6, amount: 21000 }} oldRegime={p.regime === "old"} lang="en" onSpent={noop} />);
      harvest(<Review persona={p} lang="en" onConfirm={noop} onRetry={noop} year={year} />);
      if (year) harvest(<YearCard year={year} lang="en" />);
      harvest(<Hook hook={hookFor(p, summary)} lang="en" onLeave={noop} onDone={noop} />);
      harvest(<DashboardCard slips={[sampleRead(s)]} lang="en" onOpen={noop} />);
    }
    harvest(<Start lang="en" onRead={noop} />);
    const entries = SAMPLE_SLIPS.map((s, i) => ({ id: `p${i}`, slip: sampleRead(s), colour: "green" as const }));
    harvest(
      <Library lang="en" entries={entries} selected={["p0"]} setSelected={noop} notes={["A note"]} onDismissNotes={noop} undoCount={1} onUndo={noop} onView={noop} onDelete={noop} onAdd={noop} onStartOver={noop} />,
    );
    // Changed jobs this year, and leaving a job, in every state.
    const karan = samplePersona("karan");
    const oldMonth = (month: string, name = KARAN_OLD.name) => ({ ...sampleRead({ ...KARAN_OLD, month, name }), file: "old.pdf" });
    const oldAll = KARAN_OLD_MONTHS.map((m) => oldMonth(m));
    const odd = [oldMonth("March 2026"), oldMonth("May 2026", "Riya Sharma"), oldMonth("April 2026"), oldMonth("April 2026"), { ...oldMonth("June 2026"), month: null }];
    harvest(<SwitchBanner persona={karan} lang="en" go={noop} />);
    for (const slips of [[karan.slip], [karan.slip, ...oldAll], [karan.slip, oldAll[0], oldAll[3]], [karan.slip, ...odd]])
      for (const stage of ["check", "review", "sent"] as const) harvest(<Switch persona={karan} slips={slips} lang="en" onAsk={noop} initial={{ stage }} />);
    for (const typed of [{ gross: 15_00_000, tds: 1_80_000 }, { gross: 2_00_000, tds: 40_000 }, { gross: 6_00_000, tds: 0 }, { gross: 8_00_000, tds: 60_000 }])
      for (const stage of ["check", "review", "sent"] as const) {
        harvest(<Switch persona={karan} slips={[karan.slip]} lang="en" onAsk={noop} initial={{ stage, mode: "typed", typed }} />);
        harvest(<Switch persona={samplePersona("arjun")} slips={[]} lang="en" onAsk={noop} initial={{ stage, mode: "typed", typed }} />);
      }
    harvest(<Switch persona={karan} slips={[karan.slip, ...oldAll]} lang="en" initial={{ joined: (karan.slip.month && 2026 * 12 + 3) || 0 }} />);
    harvest(<Switch persona={{ ...karan, slip: { ...karan.slip, month: "March 2027" } }} slips={[]} lang="en" initial={{ mode: "typed", typed: { gross: 15_00_000, tds: 50_000 } }} />);
    harvest(<Switch persona={{ ...karan, slip: { ...karan.slip, month: null } }} slips={[]} lang="en" />);
    const leaving: Partial<LeavingStart>[] = [
      {},
      { servedDays: 20, assetsReturned: false, assetRecovery: 45_000, loans: 20_000, bonus: 50_000, bills: 6_000 },
      { servedDays: 30, recoveryOn: "basic" },
      { fixedTerm: true, joined: "2025-06-01" },
      { requested: true },
      { servedDays: 0, noticeDays: 90, assetsReturned: false, assetRecovery: 2_00_000, leaveDays: 0 },
      { joined: "" },
      { lastDay: "2027-02-14", leaveDays: 400, bonus: 10_00_000 },
    ];
    for (const s of SAMPLE_SLIPS) for (const initial of leaving) harvest(<Leaving persona={samplePersona(s.id)} lang="en" onAsk={noop} initial={initial} />);

    // Tax Passport: switcher with and without the old job, everyone else, every stage.
    const keep = () => {};
    for (const stage of ["passport", "shared", "stopped"] as const)
      for (const detail of [false, true]) {
        harvest(<Passport persona={karan} slips={[karan.slip]} lang="en" go={noop} onAsk={noop} oldSlips={oldAll} setOldSlips={keep} initial={{ stage, detail, withEmployer: true, employer: "Kaveri", email: "hr@x.com" }} />);
        harvest(<Passport persona={karan} slips={[karan.slip]} lang="en" go={noop} onAsk={noop} oldSlips={[]} setOldSlips={keep} initial={{ stage, detail, email: "hr@x.com" }} />);
      }
    for (const s of SAMPLE_SLIPS) harvest(<Passport persona={samplePersona(s.id)} slips={[]} lang="en" onAsk={noop} oldSlips={[]} setOldSlips={keep} />);
    harvest(<Passport persona={{ ...karan, slip: { ...karan.slip, month: "March 2027" } }} slips={[]} lang="en" oldSlips={oldAll} setOldSlips={keep} />);
    harvest(<Passport persona={{ ...karan, slip: { ...karan.slip, month: null } }} slips={[]} lang="en" oldSlips={[]} setOldSlips={keep} />);

    // Keys found by reading the source (strings the screens above can't reach) are kept.
    for (const k of JSON.parse(readFileSync("scripts/i18n-keys.json", "utf8")) as string[]) keys.add(k);
    const sorted = [...keys].sort();
    writeFileSync("scripts/i18n-keys.json", JSON.stringify(sorted, null, 1));
    console.log(`harvested ${sorted.length} keys`);
  });
});
