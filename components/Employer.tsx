"use client";
import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import {
  MIN_GROUP, PAYROLL_MONTHS, REASONS, SAMPLE_MONTH, checkPayroll, exceptionsCsv, monthsLeft, payrollCsv, pfChange, planResult, readPayrollCsv, sampleCompany, sampleProofs, sampleUse,
  type Plan, type Reason, type StaffCheck, type StaffRow,
} from "@/lib/employer";
import { lakhs, rupees } from "@/lib/format";
import { LANGS, type UiLang } from "@/lib/langs";
import { payMessage } from "@/lib/pay-message";
import { Icon, type IconName } from "./Icon";
import { fill, useCountUp, useScreenEnter } from "./motion";
import { SwaySprout } from "./SwaySprout";
import "./employer.css";

type TabId = "check" | "staff" | "change" | "savings";
const TABS: { id: TabId; icon: IconName; name: string }[] = [
  { id: "check", icon: "shield", name: "Tax check" },
  { id: "staff", icon: "files", name: "Staff" },
  { id: "change", icon: "swap", name: "Pay change" },
  { id: "savings", icon: "plan", name: "Savings" },
];
const count = (n: number) => Math.round(n).toLocaleString("en-IN");
const SAMPLE = sampleCompany();

function download(name: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: "text/csv;charset=utf-8" }));
  const a = Object.assign(document.createElement("a"), { href: url, download: name });
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1_000);
}

const Head = ({ title, children }: { title: string; children: ReactNode }) => (
  <div>
    <h1 className="greeting">{title}</h1>
    <p className="muted small">{children}</p>
  </div>
);

function Stat({ value, label, tone }: { value: number; label: string; tone: "green" | "amber" | "red" }) {
  const ref = useCountUp(value, count);
  return (
    <div className="em-stat">
      <b ref={ref}>{count(value)}</b>
      <span>
        <i className={`em-dot ${tone}`} aria-hidden="true" />
        {label}
      </span>
    </div>
  );
}

// ---------- 1. Tax check ----------

/** One exception: tap for the tax due, where the current cut ends up, and what to cut instead. */
function Case({ c, left }: { c: StaffCheck; left: number }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  const short = c.gap < 0;
  const top = Math.max(1, c.due, c.byMarch);
  const r = REASONS[c.reason as Exclude<Reason, "clear">];
  const facts: [string, number][] = [
    ["Yearly pay", c.row.pay],
    ["Bonus", c.row.bonus],
    ["Earlier job pay", c.row.prevPay],
    ["Claims (old regime)", c.row.claims],
    ["Earlier job tax", c.row.prevTax],
    ["Tax cut so far", c.row.taxToDate],
    ["Cut this month", c.row.taxThisMonth],
  ];
  return (
    <li className="em-case">
      <button type="button" aria-expanded={open} aria-controls={id} onClick={() => setOpen(!open)}>
        <span className={`em-dot ${short ? "amber" : "red"}`} aria-hidden="true" />
        <span className="em-who">
          <b>{c.row.id}</b>
          <span className="muted small">
            {c.row.team} · {r.name}
          </span>
        </span>
        <span className="em-gap">
          <b>{rupees(Math.abs(c.gap))}</b>
          <span className="muted small">{short ? "short" : "extra"}</span>
        </span>
        <Icon name="down" size={18} />
      </button>
      <div id={id} className="em-case-body" hidden={!open}>
        <p className="small">{r.why}</p>
        <div className="mini-bars">
          <span>Tax due</span>
          <span className="mini-track">
            <i style={fill((c.due / top) * 100)} />
          </span>
          <b>{rupees(c.due)}</b>
          <span>By March</span>
          <span className="mini-track">
            <i className="was" style={fill((c.byMarch / top) * 100)} />
          </span>
          <b>{rupees(c.byMarch)}</b>
        </div>
        <p className="em-fix">
          <Icon name="check" size={18} />
          <span>
            {c.fixMonthly ? (
              <>
                Cut <b>{rupees(c.fixMonthly)}</b> a month for the {left === 1 ? "last month" : `${left} months left`}
              </>
            ) : (
              <>
                Cut <b>₹0</b> from this month
                {c.refund > 0 && `. ${rupees(c.refund)} already cut comes back in their return`}
              </>
            )}
          </span>
        </p>
        <dl className="tp-rows">
          {facts
            .filter(([, v]) => v > 0)
            .map(([k, v]) => (
              <div key={k}>
                <dt>{k}</dt>
                <dd>{rupees(v)}</dd>
              </div>
            ))}
        </dl>
      </div>
    </li>
  );
}

function TaxCheck() {
  const [file, setFile] = useState<{ name: string; rows: StaffRow[]; skipped: string[] } | null>(null);
  const [month, setMonth] = useState<string>(SAMPLE_MONTH);
  const [error, setError] = useState<string | null>(null);
  const [fixed, setFixed] = useState(false);
  const [only, setOnly] = useState<Reason | "all">("all");
  const [more, setMore] = useState(6);
  const [over, setOver] = useState(false);
  const left = monthsLeft(month);
  const rows = file?.rows ?? SAMPLE;
  const report = useMemo(() => checkPayroll(rows, left), [rows, left]);
  // "Apply" puts the suggested cut in every exception and checks the payroll again.
  const shown = useMemo(
    () => (fixed ? checkPayroll(report.all.map((c) => (c.reason === "clear" ? c.row : { ...c.row, taxThisMonth: c.fixMonthly })), left) : report),
    [fixed, report, left],
  );
  const issues = [...report.short, ...report.extra];
  const reasons = (Object.keys(REASONS) as Exclude<Reason, "clear">[]).map((k) => ({ k, n: issues.filter((c) => c.reason === k).length })).filter((r) => r.n);
  const list = only === "all" ? issues : issues.filter((c) => c.reason === only);
  const start = (next: typeof file, m: string) => {
    setFile(next);
    setMonth(m);
    setError(null);
    setFixed(false);
    setOnly("all");
    setMore(6);
  };
  const read = async (f: File | undefined) => {
    if (!f) return;
    try {
      if (/\.(xlsx?|xlsm|ods|pdf|docx?)$/i.test(f.name)) throw new Error("Please save the sheet as CSV first: in Excel, File, Save as, CSV UTF-8.");
      if (f.size > 15_000_000) throw new Error("This file is over 15 MB. Upload one payroll month at a time.");
      const r = readPayrollCsv(await f.text());
      start({ name: f.name, ...r }, month);
    } catch (e) {
      setError((e as Error).message);
    }
  };

  return (
    <div className="stack">
      <Head title={`${month} payroll`}>{file ? `${file.name} · ${count(rows.length)} staff` : `Sample company · ${count(rows.length)} staff · made-up data`}</Head>

      <section className="card stack" aria-labelledby="em-result">
        <h2 id="em-result" className="section-title">
          {issues.length && !fixed ? `${count(issues.length)} to fix before you close` : "Ready to close"}
        </h2>
        <div className="em-bar" role="img" aria-label={`${shown.clear} clear, ${shown.short.length} too little tax, ${shown.extra.length} ${fixed ? "get a refund in their return" : "too much tax"}`}>
          <i className="green" style={{ flexGrow: shown.clear }} />
          <i className="amber" style={{ flexGrow: shown.short.length }} />
          <i className="red" style={{ flexGrow: shown.extra.length }} />
        </div>
        <div className="em-stats">
          <Stat value={shown.clear} label="Clear" tone="green" />
          <Stat value={shown.short.length} label="Too little tax" tone="amber" />
          <Stat value={shown.extra.length} label={fixed ? "Refund due" : "Too much tax"} tone="red" />
        </div>
        {issues.length > 0 && (
          <>
            <p className="small">
              {fixed ? (
                `Every monthly cut now matches the year's tax.${shown.extra.length ? " Tax already overcut comes back in the employee's return." : ""} Download the list and update payroll.`
              ) : (
                <>
                  At this rate, <b>{rupees(report.shortBy)}</b> of tax is short by March and <b>{rupees(report.extraBy)}</b> is cut that nobody owes.
                </>
              )}
            </p>
            <div className="button-row">
              <button type="button" className={fixed ? "secondary" : "primary"} onClick={() => setFixed(!fixed)}>
                {fixed ? "Undo" : "Apply suggested cuts (demo)"}
              </button>
              <button type="button" className={fixed ? "primary" : "secondary"} onClick={() => download(`aprilse-${month.toLowerCase()}-to-fix.csv`, exceptionsCsv(issues))}>
                Download list
              </button>
            </div>
          </>
        )}
      </section>

      {issues.length > 0 && !fixed && (
        <section className="card stack" aria-labelledby="em-list">
          <h2 id="em-list" className="section-title">
            Who and why
          </h2>
          <div className="em-chips" role="group" aria-label="Reason">
            <button type="button" aria-pressed={only === "all"} onClick={() => setOnly("all")}>
              All {issues.length}
            </button>
            {reasons.map(({ k, n }) => (
              <button key={k} type="button" aria-pressed={only === k} onClick={() => { setOnly(k); setMore(6); }}>
                {REASONS[k].name} {n}
              </button>
            ))}
          </div>
          <ul className="em-cases">
            {list.slice(0, more).map((c) => (
              <Case key={c.row.id} c={c} left={left} />
            ))}
          </ul>
          {list.length > more && (
            <button type="button" className="ghost" onClick={() => setMore(more + 20)}>
              Show more ({count(list.length - more)})
            </button>
          )}
        </section>
      )}

      <section
        className={`card stack em-upload${over ? " over" : ""}`}
        aria-labelledby="em-own"
        onDragOver={(e) => { e.preventDefault(); setOver(true); }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => { e.preventDefault(); setOver(false); void read(e.dataTransfer.files[0]); }}
      >
        <h2 id="em-own" className="section-title">
          Check your own file
        </h2>
        <p className="muted small">A CSV from your payroll software. It is read in this browser and never uploaded.</p>
        <div className="em-own-row">
          <label className="field">
            <span className="field-label">Payroll month</span>
            <select value={month} onChange={(e) => start(file, e.target.value)}>
              {PAYROLL_MONTHS.map((m) => (
                <option key={m}>{m}</option>
              ))}
            </select>
          </label>
          <label className="upload-button">
            <input type="file" accept=".csv,text/csv" className="visually-hidden" onChange={(e) => { void read(e.target.files?.[0]); e.target.value = ""; }} />
            <Icon name="upload" size={18} />
            <span>Upload CSV</span>
          </label>
        </div>
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        {file && file.skipped.length > 0 && (
          <details className="more">
            <summary>{count(file.skipped.length)} rows skipped</summary>
            <ul className="muted small">
              {file.skipped.slice(0, 20).map((s) => (
                <li key={s}>{s}</li>
              ))}
            </ul>
          </details>
        )}
        <div className="button-row">
          <button type="button" className="link-button" onClick={() => download("aprilse-sample-payroll.csv", payrollCsv(SAMPLE))}>
            Download sample file
          </button>
          {file && (
            <button type="button" className="link-button" onClick={() => start(null, SAMPLE_MONTH)}>
              Back to the sample company
            </button>
          )}
        </div>
      </section>
    </div>
  );
}

// ---------- 2. Staff: proofs, questions and the privacy wall ----------

function Staff() {
  const proofs = useMemo(() => sampleProofs(), []);
  const use = useMemo(() => sampleUse(), []);
  const [reminded, setReminded] = useState(false);
  const [team, setTeam] = useState(use[0].team);
  const total = (k: "done" | "pending" | "returned") => proofs.reduce((t, p) => t + p[k], 0);
  const picked = use.find((u) => u.team === team)!;
  return (
    <div className="stack">
      <Head title="Staff">Sample company · made-up data</Head>
      <section className="card stack" aria-labelledby="em-proofs">
        <h2 id="em-proofs" className="section-title">
          Investment proofs
        </h2>
        <div className="em-bar" role="img" aria-label={`${total("done")} done, ${total("pending")} pending, ${total("returned")} returned`}>
          <i className="green" style={{ flexGrow: total("done") }} />
          <i className="amber" style={{ flexGrow: total("pending") }} />
          <i className="red" style={{ flexGrow: total("returned") }} />
        </div>
        <div className="em-stats">
          <Stat value={total("done")} label="Done" tone="green" />
          <Stat value={total("pending")} label="Pending" tone="amber" />
          <Stat value={total("returned")} label="Returned" tone="red" />
        </div>
        <ul className="em-teams">
          {proofs.map((p) => (
            <li key={p.team}>
              <span>{p.team}</span>
              <span className="em-bar thin" role="img" aria-label={`${p.done} done, ${p.pending} pending, ${p.returned} returned`} title={`${p.done} done, ${p.pending} pending, ${p.returned} returned`}>
                <i className="green" style={{ flexGrow: p.done }} />
                <i className="amber" style={{ flexGrow: p.pending }} />
                <i className="red" style={{ flexGrow: p.returned }} />
              </span>
              <b>{Math.round((p.done / p.size) * 100)}%</b>
            </li>
          ))}
        </ul>
        <button type="button" className="primary" disabled={reminded} onClick={() => setReminded(true)}>
          {reminded ? `${count(total("pending") + total("returned"))} reminded (demo)` : `Remind ${count(total("pending") + total("returned"))} staff (demo)`}
        </button>
        <p className="muted small">Form 124 for rent and investment claims, Form 122 for an earlier job. Each person gets the reminder in their own language.</p>
      </section>

      <section className="card stack" aria-labelledby="em-ask">
        <h2 id="em-ask" className="section-title">
          What teams ask about
        </h2>
        <div className="em-chips" role="group" aria-label="Team">
          {use.map((u) => (
            <button key={u.team} type="button" aria-pressed={u.team === team} onClick={() => setTeam(u.team)}>
              {u.team}
            </button>
          ))}
        </div>
        <div aria-live="polite">
          {picked.hidden ? (
            <div className="em-hidden">
              <Icon name="shield" size={28} />
              <b>Hidden to protect privacy</b>
              <span className="muted small">
                {picked.team} has {picked.size} people. Groups under {MIN_GROUP} are never shown.
              </span>
            </div>
          ) : (
            <>
              <p className="small muted">
                {count(picked.using)} of {count(picked.size)} used AprilSe this month
              </p>
              <div className="mini-bars em-topics">
                {picked.topics.map(([name, share]) => (
                  <div key={name}>
                    <span>{name}</span>
                    <span className="mini-track">
                      <i style={fill(share)} />
                    </span>
                    <b>{share}%</b>
                  </div>
                ))}
              </div>
            </>
          )}
        </div>
      </section>

      <section className="card stack em-wall" aria-labelledby="em-wall">
        <h2 id="em-wall" className="section-title">
          <Icon name="shield" size={20} /> HR never sees
        </h2>
        <ul>
          {(
            [
              ["ask", "What anyone asks"],
              ["upload", "Payslips they upload"],
              ["briefcase", "Who checks leaving or a job change"],
              ["passport", "Tax Passports"],
              ["doc", "Who talks to a CA"],
            ] as [IconName, string][]
          ).map(([icon, text]) => (
            <li key={text}>
              <Icon name={icon} size={18} />
              {text}
            </li>
          ))}
        </ul>
        <p className="muted small">Staff see this same list in the app.</p>
      </section>
    </div>
  );
}

// ---------- 3. Pay change ----------

function PayChange() {
  const [basic, setBasic] = useState(40_000);
  const [inside, setInside] = useState(false);
  const [lang, setLang] = useState<UiLang>("en");
  const [sent, setSent] = useState(false);
  const c = pfChange(basic, inside);
  const down = useCountUp(c.takeHomeDown, rupees);
  return (
    <div className="stack">
      <Head title="Why did my pay change?">PF ceiling up from ₹15,000 to ₹25,000 on 17 September 2026</Head>
      <section className="card stack" aria-labelledby="em-pf">
        <h2 id="em-pf" className="section-title">
          Take-home falls by <span className="lime" ref={down}>{rupees(c.takeHomeDown)}</span> a month
        </h2>
        <label className="em-slider">
          <span>
            Basic pay a month <b>{rupees(basic)}</b>
          </span>
          <input className="slider" type="range" min={10_000} max={60_000} step={1_000} value={basic} onChange={(e) => { setBasic(Number(e.target.value)); setSent(false); }} />
        </label>
        <div className="segmented" role="group" aria-label="Employer's PF share">
          <button type="button" aria-pressed={!inside} onClick={() => setInside(false)}>
            Paid on top of CTC
          </button>
          <button type="button" aria-pressed={inside} onClick={() => setInside(true)}>
            Inside CTC
          </button>
        </div>
        <div className="mini-bars">
          <span>August PF</span>
          <span className="mini-track">
            <i className="was" style={fill((c.before / 3_000) * 100)} />
          </span>
          <b>{rupees(c.before)}</b>
          <span>October PF</span>
          <span className="mini-track">
            <i style={fill((c.after / 3_000) * 100)} />
          </span>
          <b>{rupees(c.after)}</b>
        </div>
        <p className="muted small">For staff whose PF is capped at the ceiling. The small change in tax is left out.</p>
      </section>

      <section className="card stack" aria-labelledby="em-msg">
        <h2 id="em-msg" className="section-title">
          One message, {LANGS.length} languages
        </h2>
        <div className="em-chips" role="group" aria-label="Language">
          {LANGS.map((l) => (
            <button key={l.code} type="button" lang={l.code} aria-label={l.name} aria-pressed={lang === l.code} onClick={() => setLang(l.code)}>
              {l.native}
            </button>
          ))}
        </div>
        {c.more > 0 ? (
          <>
            <blockquote className="em-phone" lang={lang} aria-live="polite">
              {payMessage(lang, rupees(c.before), rupees(c.after), rupees(c.takeHomeDown))}
            </blockquote>
            <button type="button" className="primary" disabled={sent} onClick={() => setSent(true)}>
              {sent ? "Sent to staff (demo)" : "Send to staff (demo)"}
            </button>
            <p className="muted small">Draft translations: have a native speaker check them before a real send.</p>
          </>
        ) : (
          <p className="small">No message needed: basic pay is under the old ceiling, so PF stays at {rupees(c.after)}.</p>
        )}
      </section>
    </div>
  );
}

// ---------- 4. Savings ----------

function Slider({ label, value, show, min, max, step, onChange }: { label: string; value: number; show: string; min: number; max: number; step: number; onChange: (n: number) => void }) {
  return (
    <label className="em-slider">
      <span>
        {label} <b>{show}</b>
      </span>
      <input className="slider" type="range" min={min} max={max} step={step} value={value} aria-valuetext={show} onChange={(e) => onChange(Number(e.target.value))} />
    </label>
  );
}

function Savings() {
  const [p, setP] = useState<Plan>({ staff: 2_000, taxedShare: 0.25, taxedPay: 16_00_000, way: "perks", monthly: 5_000, actShare: 0.3 });
  const set = <K extends keyof Plan>(k: K) => (v: Plan[K]) => setP((x) => ({ ...x, [k]: v }));
  const r = planResult(p);
  const gain = useCountUp(r.staffGain, rupees);
  const top = Math.max(1, r.staffGain, r.fee);
  return (
    <div className="stack">
      <Head title="Savings">What staff gain with no pay rise, shown honestly</Head>
      <section className="card stack" aria-labelledby="em-gain">
        <h2 id="em-gain" className="section-title">
          Staff keep <span className="lime" ref={gain}>{rupees(r.staffGain)}</span> more a year
        </h2>
        <div className="em-bar" role="img" aria-label={`${r.untaxed} staff gain nothing, ${r.taxed} could gain`}>
          <i className="grey" style={{ flexGrow: r.untaxed }} />
          <i className="lime" style={{ flexGrow: r.taxed }} />
        </div>
        <div className="em-two">
          <p>
            <b>{count(r.untaxed)}</b>
            <span className="muted small">gain ₹0: they pay no tax</span>
          </p>
          <p>
            <b>{count(r.taxed)}</b>
            <span className="muted small">could save {rupees(r.savedEach)} each</span>
          </p>
        </div>
        <div className="mini-bars">
          <span>Staff gain</span>
          <span className="mini-track">
            <i style={fill((r.staffGain / top) * 100)} />
          </span>
          <b>{rupees(r.staffGain)}</b>
          <span>AprilSe fee</span>
          <span className="mini-track">
            <i className="was" style={fill((r.fee / top) * 100)} />
          </span>
          <b>{rupees(r.fee)}</b>
        </div>
        <p className="muted small">
          The gain goes to staff, not to the company. Fee assumed at ₹{r.perHead} per employee a month; the employee app stays free.
        </p>
      </section>
      <section className="card stack" aria-labelledby="em-inputs">
        <h2 id="em-inputs" className="section-title">
          Your company
        </h2>
        <div className="segmented" role="group" aria-label="How they save">
          <button type="button" aria-pressed={p.way === "perks"} onClick={() => set("way")("perks")}>
            SmartPerks
          </button>
          <button type="button" aria-pressed={p.way === "nps"} onClick={() => set("way")("nps")}>
            Employer NPS
          </button>
        </div>
        <Slider label="Staff" value={p.staff} show={count(p.staff)} min={200} max={10_000} step={100} onChange={set("staff")} />
        <Slider label="Earning above ₹12.75L" value={Math.round(p.taxedShare * 100)} show={`${Math.round(p.taxedShare * 100)}%`} min={0} max={100} step={5} onChange={(n) => set("taxedShare")(n / 100)} />
        <Slider label="Their average pay" value={p.taxedPay} show={lakhs(p.taxedPay)} min={13_00_000} max={40_00_000} step={50_000} onChange={set("taxedPay")} />
        <Slider label="Moved each month" value={p.monthly} show={rupees(p.monthly)} min={1_000} max={10_000} step={500} onChange={set("monthly")} />
        <Slider label="Who will act on it" value={Math.round(p.actShare * 100)} show={`${Math.round(p.actShare * 100)}%`} min={5} max={100} step={5} onChange={(n) => set("actShare")(n / 100)} />
        <p className="muted small">
          {p.way === "nps"
            ? "NPS counts up to 14% of basic, taking basic as half of pay. It stays locked for years."
            : "Tax-free only for real work spending your plan covers. Have a CA confirm the categories first."}
        </p>
      </section>
    </div>
  );
}

/** AprilSe for employers: four places, sample data, no sign-in. The tab is in the address, so each can be linked. */
export function Employer() {
  const router = useRouter();
  const [tab, setTab] = useState<TabId>("check");
  const steps = useRef(0);
  useEffect(() => {
    const fromAddress = () => {
      const h = window.location.hash.slice(1) as TabId;
      setTab(TABS.some((t) => t.id === h) ? h : "check");
      window.scrollTo({ top: 0 });
    };
    const onPop = () => {
      steps.current = Math.max(0, steps.current - 1);
      fromAddress();
    };
    fromAddress();
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);
  const go = (id: TabId) => {
    if (id === tab) return;
    window.history.pushState(null, "", `#${id}`);
    steps.current++;
    setTab(id);
    window.scrollTo({ top: 0 });
  };
  const back = () => (steps.current > 0 ? window.history.back() : router.push("/"));
  const ref = useScreenEnter(tab);
  return (
    <div className="app employer" data-stage="app" data-screen="employer" lang="en">
      <a className="skip-link" href="#em-content">
        Skip to content
      </a>
      <nav className="nav" aria-label="Main">
        <div className="nav-brand">
          <span className="wordmark" role="img" aria-label="AprilSe">
            <SwaySprout height={26} />
            <span aria-hidden="true">
              april<span>se</span>
            </span>
          </span>
        </div>
        <ul className="nav-items">
          {TABS.map((t) => (
            <li key={t.id}>
              <button type="button" className="nav-item" aria-current={tab === t.id ? "page" : undefined} onClick={() => go(t.id)}>
                <Icon name={t.icon} size={22} />
                <span>{t.name}</span>
              </button>
            </li>
          ))}
        </ul>
        <div className="nav-foot">
          <p className="concept-note">A Mesa BSL concept for SalarySe. Sample data; CA review pending.</p>
        </div>
      </nav>
      <div className="main-col">
        <header className="topbar">
          <button type="button" className="back-button icon-back" onClick={back} aria-label="Back">
            <Icon name="back" />
            <span className="back-label">Back</span>
          </button>
          <div className="em-title">
            <b>For employers</b>
            <span className="muted small">Payroll and HR</span>
          </div>
          <span className="em-demo">Demo</span>
        </header>
        <main className="screen" id="em-content" ref={ref}>
          {/* Each place keeps its state when you switch away and come back. */}
          <section hidden={tab !== "check"}><TaxCheck /></section>
          <section hidden={tab !== "staff"}><Staff /></section>
          <section hidden={tab !== "change"}><PayChange /></section>
          <section hidden={tab !== "savings"}><Savings /></section>
        </main>
        <p className="trust">AprilSe suggests, payroll decides. Estimates on 2026-27 rules; a CA should confirm.</p>
      </div>
    </div>
  );
}
