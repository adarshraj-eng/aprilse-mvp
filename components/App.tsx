"use client";
import { useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { allowanceSoFar, bucketsFor, demoSpent, type Spent } from "@/lib/buckets";
import { groupByPerson, type Entry } from "@/lib/library";
import { hookFor } from "@/lib/hook";
import { baseLang, isUiLang, LANGS, type UiLang } from "@/lib/langs";
import { paydaySummary, type Screen } from "@/lib/payday";
import type { PayslipRead } from "@/lib/payslip";
import { sortSlips } from "@/lib/payslip-many";
import { personaFromSlip } from "@/lib/personas";
import { RULES } from "@/lib/tax";
import { personKey, yearSoFar } from "@/lib/year";
import { Chat, useAsk } from "./Chat";
import { ForYou } from "./ForYou";
import { Home, type SentRequest } from "./Home";
import { Hook } from "./Hook";
import { Icon, type IconName } from "./Icon";
import { Leaving } from "./Leaving";
import { Passport } from "./Passport";
import { Library } from "./Library";
import { LifeCard, Switch, SwitchBanner } from "./Switch";
import { SwaySprout } from "./SwaySprout";
import { useScreenEnter } from "./motion";
import { Payday } from "./Payday";
import { Raise } from "./Raise";
import { Review } from "./Review";
import { Save } from "./Save";
import { Start } from "./Start";
import { Translator } from "./Translator";
import { pick } from "./ui";

const NAV: { id: Screen; icon: IconName; en: string; hi: string }[] = [
  { id: "foryou", icon: "spark", en: "For you", hi: "आपके लिए" },
  { id: "home", icon: "home", en: "Home", hi: "होम" },
  { id: "payslip", icon: "payslip", en: "Payslip", hi: "स्लिप" },
  { id: "save", icon: "save", en: "Save tax", hi: "टैक्स बचाएँ" },
  { id: "passport", icon: "passport", en: "Passport", hi: "पासपोर्ट" },
  { id: "plan", icon: "plan", en: "Plan", hi: "प्लान" },
  { id: "ask", icon: "ask", en: "Ask", hi: "पूछें" },
];

/** Names of every screen, for the screen's label; the last two open from cards, not the menu. */
const SCREEN_NAME: Record<Screen, { en: string; hi: string }> = {
  ...(Object.fromEntries(NAV.map((n) => [n.id, { en: n.en, hi: n.hi }])) as Record<Screen, { en: string; hi: string }>),
  switch: { en: "Changed jobs this year", hi: "इस साल नौकरी बदली" },
  leaving: { en: "Leaving this job", hi: "यह नौकरी छोड़ रहे हैं" },
  passport: { en: "Tax Passport", hi: "टैक्स पासपोर्ट" },
};

/** Media query as state, without effects: true on wide desktops where the chat panel is always open. */
function useMedia(query: string) {
  return useSyncExternalStore(
    (onChange) => {
      const mq = window.matchMedia(query);
      mq.addEventListener("change", onChange);
      return () => mq.removeEventListener("change", onChange);
    },
    () => window.matchMedia(query).matches,
    () => false,
  );
}

/** Language picker: English, Hindi and eight more Indian languages. */
function LangMenu({ value, onChange }: { value: UiLang; onChange: (l: UiLang) => void }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent | KeyboardEvent) => {
      if (e instanceof KeyboardEvent ? e.key === "Escape" : !box.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", close);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", close);
    };
  }, [open]);
  const current = LANGS.find((l) => l.code === value)!;
  return (
    <div className="lang-menu" ref={box} translate="no">
      <button type="button" className="lang-button" aria-haspopup="listbox" aria-expanded={open} aria-label={`Language: ${current.name}`} onClick={() => setOpen(!open)}>
        <Icon name="globe" size={18} />
        <span lang={value}>{current.native}</span>
        <Icon name="down" size={16} />
      </button>
      {open && (
        <ul className="lang-list" role="listbox" aria-label="Language">
          {LANGS.map((l) => (
            <li key={l.code}>
              <button
                type="button"
                role="option"
                aria-selected={l.code === value}
                onClick={() => {
                  onChange(l.code);
                  setOpen(false);
                }}
              >
                <span lang={l.code}>{l.native}</span>
                <span className="muted small">{l.name}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** Upload button in the header: reads new payslips and adds them to the library. */
function UploadButton({ lang, onRead }: { lang: "en" | "hi"; onRead: (slips: PayslipRead[], notes: string[]) => void }) {
  const t = pick(lang);
  const [busy, setBusy] = useState<{ en: string; hi: string } | null>(null);
  const [error, setError] = useState(false);
  const add = async (list: FileList | null) => {
    const files = [...(list ?? [])].slice(0, 24);
    if (!files.length || busy) return;
    setError(false);
    setBusy({ en: "Reading…", hi: "पढ़ रहे हैं…" });
    try {
      const { readFiles } = await import("@/lib/read-file");
      const r = await readFiles(files, setBusy);
      onRead(r.slips, r.notes);
    } catch {
      setError(true);
    } finally {
      setBusy(null);
    }
  };
  return (
    <label className={`upload-button${error ? " upload-error" : ""}`} title={t("Upload a payslip: PDF, Word, photo or scan", "सैलरी स्लिप अपलोड करें: PDF, Word, फ़ोटो या स्कैन")}>
      <input type="file" multiple className="visually-hidden" disabled={busy !== null} onChange={(e) => { add(e.target.files); e.target.value = ""; }} />
      <Icon name="upload" size={18} />
      <span>{busy ? busy[lang] : error ? t("Couldn't read, try again", "पढ़ा नहीं गया, फिर कोशिश करें") : t("Upload payslip", "स्लिप अपलोड करें")}</span>
    </label>
  );
}

type Stage = "start" | "review" | "library" | "app";

export function App() {
  // The library: every payslip uploaded so far. Viewing: the ones picked to look at, and the one on screen.
  const [entries, setEntries] = useState<Entry[]>([]);
  const [selected, setSelected] = useState<string[]>([]);
  const [viewing, setViewing] = useState<string[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [notes, setNotes] = useState<string[]>([]);
  const [deleted, setDeleted] = useState<Entry[]>([]);
  const [stage, setStage] = useState<Stage>("start");
  const nextId = useRef(0);

  const [uiLang, setUiLang] = useState<UiLang>("en");
  const lang = baseLang(uiLang);
  // A payslip opens on "for you": SalarySe's products matched to it, before anything else.
  const [screen, setScreen] = useState<Screen>("foryou");
  // Screens visited, for the back button.
  const [history, setHistory] = useState<Screen[]>([]);
  // The full-screen hook after "Looks right", before it shrinks into the header pill.
  const [hookOpen, setHookOpen] = useState(false);
  const [visited, setVisited] = useState<Screen[]>(["foryou"]);
  const [planSalary, setPlanSalary] = useState<number | null>(null);
  const [saveSalary, setSaveSalary] = useState<number | null>(null);
  const [sent, setSent] = useState<SentRequest | null>(null);
  // An earlier job's payslips, uploaded on the job-switch check or the Tax Passport: shared by both.
  const [oldSlips, setOldSlips] = useState<PayslipRead[]>([]);

  const slip = entries.find((e) => e.id === activeId)?.slip ?? null;
  const persona = useMemo(() => (slip ? personaFromSlip(slip) : null), [slip]);
  const summary = useMemo(() => (persona ? paydaySummary(persona) : null), [persona]);
  const hook = useMemo(() => (persona && summary ? hookFor(persona, summary) : null), [persona, summary]);
  // Year so far uses every payslip uploaded for this person, not just the ones being viewed.
  const year = useMemo(() => (slip ? yearSoFar(entries.map((e) => e.slip), slip) : null), [entries, slip]);
  // Allowance buckets from this payslip. Spends are made up for the demo and kept per payslip while the app is open.
  const buckets = useMemo(() => (persona ? bucketsFor(persona) : null), [persona]);
  const soFar = useMemo(() => (slip ? allowanceSoFar(entries.map((e) => e.slip), slip) : null), [entries, slip]);
  const [spentBy, setSpentBy] = useState<Record<string, Spent>>({});
  const spent: Spent =
    persona && buckets && buckets.kind !== "none" && buckets.kind !== "raise" ? (spentBy[persona.id] ?? demoSpent(buckets.buckets)) : {};
  const ask = useAsk(persona, lang, uiLang);
  const wide = useMedia("(min-width: 1320px) and (min-height: 541px)");
  const screenRef = useScreenEnter(`${activeId ?? "none"}-${stage}-${screen}`);

  // On a phone the keyboard covers part of the screen. While the Ask page is open, fit it to the part
  // that is still visible and keep the page at the top, so the heading, Talk to a CA and the typing box
  // never scroll away.
  const askPageOpen = stage === "app" && screen === "ask" && !wide;
  useEffect(() => {
    const vv = window.visualViewport;
    if (!askPageOpen || !vv) return;
    const root = document.documentElement;
    let full = vv.height;
    const fit = () => {
      full = Math.max(full, vv.height);
      root.style.setProperty("--visible-h", `${Math.round(vv.height)}px`);
      // Keyboard open: the person is typing their own question, so the suggestions step aside.
      root.dataset.keyboard = vv.height < full * 0.8 ? "open" : "";
      if (window.scrollY !== 0) window.scrollTo(0, 0);
    };
    fit();
    vv.addEventListener("resize", fit);
    vv.addEventListener("scroll", fit);
    return () => {
      vv.removeEventListener("resize", fit);
      vv.removeEventListener("scroll", fit);
      root.style.removeProperty("--visible-h");
      delete root.dataset.keyboard;
    };
  }, [askPageOpen]);
  const t = pick(lang);
  useEffect(() => {
    document.documentElement.lang = uiLang;
  }, [uiLang]);
  // The chosen language is remembered on this device.
  useEffect(() => {
    const saved = window.localStorage?.getItem("aprilse-lang");
    // eslint-disable-next-line react-hooks/set-state-in-effect -- read once after hydration
    if (saved && isUiLang(saved)) setUiLang(saved);
  }, []);
  const chooseLang = (l: UiLang) => {
    setUiLang(l);
    try {
      window.localStorage?.setItem("aprilse-lang", l);
    } catch {}
  };

  const go = (s: Screen) => {
    // On wide screens the chat is always open on the right, so "ask" just moves focus there.
    if (s === "ask" && wide) {
      document.getElementById("ask-input-panel")?.focus();
      return;
    }
    if (s !== screen) setHistory((h) => [...h, screen].slice(-30));
    setScreen(s);
    setVisited((v) => (v.includes(s) ? v : [...v, s]));
    window.scrollTo({ top: 0 });
  };
  const back = () => {
    const prev = history[history.length - 1];
    if (!prev) return;
    setHistory((h) => h.slice(0, -1));
    setScreen(prev);
    window.scrollTo({ top: 0 });
  };
  const askAbout = (question: string, chipId?: string) => {
    ask.send(question, chipId);
    if (!wide) go("ask");
  };
  // A different payslip starts its checks afresh; the chat starts again too, as its facts change.
  const resetChecks = () => {
    setScreen("foryou");
    setVisited(["foryou"]);
    setHistory([]);
    setPlanSalary(null);
    setSaveSalary(null);
    setSent(null);
    ask.reset();
  };

  /** Adds payslips to the library. The same person and month twice keeps the fuller one. */
  const addSlips = (read: PayslipRead[], readNotes: string[], fresh: boolean) => {
    const base = fresh ? [] : entries;
    const idOf = new Map(base.map((e) => [e.slip, e]));
    const merged = sortSlips([...base.map((e) => e.slip), ...read]).map((s) => {
      const had = idOf.get(s);
      return had ?? { id: `p${nextId.current++}`, slip: s, colour: paydaySummary(personaFromSlip(s)).colour };
    });
    setEntries(merged);
    setNotes(readNotes);
    setDeleted([]);
    const kept = new Set(merged.map((e) => e.id));
    setSelected((s) => s.filter((id) => kept.has(id)));
    setViewing((v) => v.filter((id) => kept.has(id)));
    const one = read.length === 1 ? merged.find((e) => e.slip === read[0]) : undefined;
    if (fresh && merged.length === 1) {
      // One payslip: straight to "here's what we read".
      setActiveId(merged[0].id);
      setStage("review");
    } else if (!fresh && one) {
      // One more payslip added from the header: check it first, like the first one.
      resetChecks();
      setActiveId(one.id);
      setStage("review");
    } else setStage("library");
  };
  const startOver = () => {
    resetChecks();
    setEntries([]);
    setSelected([]);
    setViewing([]);
    setActiveId(null);
    setNotes([]);
    setDeleted([]);
    setOldSlips([]);
    setStage("start");
  };
  /** Shows the picked payslips, grouped by person, latest month first. The rest stay in the library. */
  const view = (ids: string[]) => {
    const order = groupByPerson(entries.filter((e) => ids.includes(e.id))).flatMap((g) => g.entries.map((e) => e.id));
    if (!order.length) return;
    resetChecks();
    setViewing(order);
    setActiveId(order[0]);
    setStage("app");
    // Upload → what we read → the hook → savings.
    setHookOpen(true);
  };
  const remove = (ids: string[]) => {
    const gone = entries.filter((e) => ids.includes(e.id));
    const rest = entries.filter((e) => !ids.includes(e.id));
    setEntries(rest);
    setDeleted(gone);
    setSelected((s) => s.filter((id) => !ids.includes(id)));
    const stillViewing = viewing.filter((id) => !ids.includes(id));
    setViewing(stillViewing);
    if (activeId && ids.includes(activeId)) {
      resetChecks();
      setActiveId(stillViewing[0] ?? null);
    }
  };
  const undo = () => {
    setEntries((e) => [...e, ...deleted]);
    setDeleted([]);
    if (stage === "start") setStage("library");
  };
  const pick_ = (id: string) => {
    if (id === activeId) return;
    resetChecks();
    setActiveId(id);
  };

  const langToggle = <LangMenu value={uiLang} onChange={chooseLang} />;
  const wordmark = (
    <span className="wordmark" role="img" aria-label="AprilSe">
      <SwaySprout height={26} />
      <span aria-hidden="true">
        april<span>se</span>
      </span>
    </span>
  );
  const activeLabel = slip ? [slip.name?.split(" ")[0], slip.month].filter(Boolean).join(" · ") : "";
  // Names stay as they are in every language.
  const names = [...new Set(entries.flatMap((e) => (e.slip.name ? [e.slip.name, ...e.slip.name.split(" ")] : [])))];

  // ---------- Start, check and the library ----------
  if (stage !== "app" || !persona || !summary || !slip) {
    const shownStage: Stage = stage === "app" ? "library" : stage;
    return (
      <div className="app" data-stage={shownStage}>
        <Translator lang={uiLang} names={names} />
        <div className="main-col">
          <header className="topbar">
            {shownStage === "review" ? (
              <button type="button" className="back-button" onClick={entries.length > 1 ? () => setStage("library") : startOver}>
                <Icon name="back" />
                {t("Back", "वापस")}
              </button>
            ) : (
              wordmark
            )}
            <span style={{ flex: 1 }} />
            {langToggle}
          </header>
          <main className="screen" ref={screenRef} lang={lang}>
            {shownStage === "start" || (!entries.length && !deleted.length) ? (
              <Start lang={lang} onRead={(read, readNotes) => addSlips(read, readNotes, true)} />
            ) : shownStage === "review" && persona ? (
              <Review
                persona={persona}
                notes={notes}
                lang={lang}
                onConfirm={() => view(entries.length > 1 ? [...new Set([activeId!, ...viewing])] : [activeId!])}
                onRetry={entries.length > 1 ? () => setStage("library") : startOver}
              />
            ) : (
              <Library
                lang={lang}
                entries={entries}
                selected={selected}
                setSelected={setSelected}
                notes={notes}
                onDismissNotes={() => setNotes([])}
                undoCount={deleted.length}
                onUndo={undo}
                onView={view}
                onDelete={remove}
                onAdd={(read, readNotes) => addSlips(read, readNotes, false)}
                onStartOver={startOver}
                onBack={viewing.length && activeId ? { label: activeLabel, go: () => setStage("app") } : undefined}
              />
            )}
          </main>
          <p className="trust" lang={lang}>
            {t(
              "AprilSe suggests, you decide. A Mesa BSL concept for SalarySe, with sample data.",
              "AprilSe सुझाव देता है, फ़ैसला आपका। SalarySe के लिए Mesa BSL का कॉन्सेप्ट, नमूना डेटा के साथ।",
            )}
          </p>
        </div>
      </div>
    );
  }

  // ---------- The app ----------
  const id = persona.id;
  // If the window widens while the chat page is open, the chat moves to the side panel and Home shows.
  const shown: Screen = screen === "ask" && wide ? "home" : screen;
  const defaultSave = persona.raise?.newAnnualGross ?? persona.annualGross;
  const viewed = viewing.map((v) => entries.find((e) => e.id === v)).filter((e): e is Entry => Boolean(e));
  const viewedPeople = groupByPerson(viewed);
  const myMonths = viewed.filter((e) => personKey(e.slip) === personKey(slip));
  const toLibrary = () => setStage("library");

  const tabs: Record<Screen, ReactNode> = {
    foryou: (
      <>
        <SwitchBanner persona={persona} lang={lang} go={go} />
        <ForYou key={id} persona={persona} lang={lang} go={go} />
      </>
    ),
    home: (
      <Home
        life={<LifeCard lang={lang} go={go} />}
        banner={<SwitchBanner persona={persona} lang={lang} go={go} />}
        persona={persona}
        summary={summary}
        lang={lang}
        go={go}
        seenPayslip={visited.includes("payslip")}
        sent={sent}
        year={year}
        buckets={buckets ?? undefined}
        spent={spent}
        soFar={soFar}
        onChangeSlip={toLibrary}
        onAsk={askAbout}
      />
    ),
    payslip: <Payday persona={persona} summary={summary} lang={lang} go={go} replyLang={uiLang} />,
    save: (
      <Save
        key={id}
        persona={persona}
        summary={summary}
        lang={lang}
        salary={saveSalary ?? defaultSave}
        setSalary={setSaveSalary}
        sent={sent}
        onSent={setSent}
        go={go}
        onAsk={askAbout}
        buckets={buckets ?? undefined}
        spent={spent}
        soFar={soFar}
        onSpent={(s) => setSpentBy((m) => ({ ...m, [id]: s }))}
      />
    ),
    plan: (
      <div className="stack">
      <Raise
        persona={persona}
        lang={lang}
        salary={planSalary ?? defaultSave}
        setSalary={setPlanSalary}
        onCut={(salary) => {
          setSaveSalary(salary);
          go("save");
        }}
        onAsk={askAbout}
      />
      <LifeCard lang={lang} go={go} />
      </div>
    ),
    switch: (
      <Switch
        key={id}
        persona={persona}
        slips={entries.map((e) => e.slip)}
        lang={lang}
        onSent={setSent}
        onAsk={askAbout}
        shared={[oldSlips, setOldSlips]}
      />
    ),
    passport: (
      <Passport
        key={id}
        persona={persona}
        slips={entries.map((e) => e.slip)}
        lang={lang}
        go={go}
        onAsk={askAbout}
        oldSlips={oldSlips}
        setOldSlips={setOldSlips}
      />
    ),
    leaving: <Leaving key={id} persona={persona} lang={lang} onAsk={askAbout} />,
    ask: null,
  };

  return (
    <div className="app" data-stage="app" data-screen={shown}>
      <Translator lang={uiLang} names={names} />
      <a className="skip-link" href="#content">
        {t("Skip to content", "सामग्री पर जाएँ")}
      </a>
      <nav className="nav" aria-label={t("Main", "मुख्य")}>
        <div className="nav-brand">{wordmark}</div>
        <ul className="nav-items">
          {NAV.map((n) => (
            <li key={n.id}>
              <button
                type="button"
                className="nav-item"
                data-panel={n.id === "ask" ? "true" : undefined}
                aria-current={shown === n.id ? "page" : undefined}
                onClick={() => go(n.id)}
              >
                <Icon name={n.icon} size={22} />
                <span>{n[lang]}</span>
              </button>
            </li>
          ))}
        </ul>
        <div className="nav-foot">
          <p className="concept-note">
            {t(
              `A Mesa BSL concept for SalarySe. Tax rules: ${RULES.regime}, ${RULES.year}; CA review pending.`,
              `SalarySe के लिए Mesa BSL का कॉन्सेप्ट। टैक्स नियम: नई व्यवस्था, ${RULES.year}; CA जाँच बाकी।`,
            )}
          </p>
        </div>
      </nav>

      <div className="main-col">
        <header className="topbar">
          {history.length > 0 && (
            <button type="button" className="back-button icon-back" onClick={back} aria-label={t("Back", "वापस")}>
              <Icon name="back" />
              <span className="back-label">{t("Back", "वापस")}</span>
            </button>
          )}
          <div className="topbar-title">
            <span className="avatar" aria-hidden="true">
              {(persona.slip.name ?? "Me")
                .split(" ")
                .map((w) => w[0])
                .slice(0, 2)
                .join("")
                .toUpperCase()}
            </span>
            <div style={{ minWidth: 0 }}>
              <p className="hello">{t(`${persona.month} payslip`, `${persona.month} की स्लिप`)}</p>
              <p className="name" translate={persona.name ? "no" : undefined}>
                {persona.name || t("Your pay", "आपकी सैलरी")}
              </p>
            </div>
          </div>
          {langToggle}

          <div className="viewbar">
            {hook && (
              <button
                type="button"
                id="status-pill"
                className={`status-pill status-${summary.colour}`}
                onClick={() => go(hook.saving ? "foryou" : hook.screen === "foryou" ? "payslip" : hook.screen)}
                aria-label={[hook.status[lang], hook.saving?.[lang]].filter(Boolean).join(" · ")}
              >
                <span className="pill-status">
                  <span className="dot" aria-hidden="true" />
                  <span className={hook.saving ? "pill-status-text" : undefined}>{hook.status[lang]}</span>
                </span>
                {hook.saving && <span className="pill-saving">{hook.saving[lang]}</span>}
              </button>
            )}
            <UploadButton lang={lang} onRead={(read, readNotes) => addSlips(read, readNotes, false)} />
            <button type="button" className="ghost small-button" onClick={toLibrary}>
              <Icon name="files" size={18} />
              {t(`My payslips · ${entries.length}`, `मेरी स्लिप · ${entries.length}`)}
            </button>
            {viewedPeople.length > 1 && (
              <label className="month-switch">
                <span className="visually-hidden">{t("Person", "व्यक्ति")}</span>
                <select value={personKey(slip)} onChange={(e) => pick_(viewedPeople.find((g) => g.key === e.target.value)!.entries[0].id)}>
                  {viewedPeople.map((g) => (
                    <option key={g.key} value={g.key}>
                      {g.name || t("Name not shown", "नाम नहीं")}
                    </option>
                  ))}
                </select>
              </label>
            )}
            {myMonths.length > 1 && (
              <label className="month-switch">
                <span className="visually-hidden">{t("Month", "महीना")}</span>
                <select value={activeId ?? ""} onChange={(e) => pick_(e.target.value)}>
                  {myMonths.map((e) => (
                    <option key={e.id} value={e.id}>
                      {e.slip.month ?? t("Month not shown", "महीना नहीं")}
                    </option>
                  ))}
                </select>
              </label>
            )}
          </div>
        </header>

        <main className="screen" id="content" ref={screenRef} lang={lang}>
          {(Object.keys(tabs) as Screen[])
            .filter((s) => s !== "ask" && (visited.includes(s) || s === shown))
            .map((s) => (
              // Each place keeps its state when you switch away and come back.
              <section key={s} hidden={shown !== s} aria-label={SCREEN_NAME[s][lang]}>
                {tabs[s]}
              </section>
            ))}
          {screen === "ask" && !wide && <Chat persona={persona} lang={lang} ask={ask} inputId="ask-input-page" />}
        </main>

        <p className="trust" lang={lang}>
          {t(
            "AprilSe suggests, you decide. Your data is used only with your consent.",
            "AprilSe सुझाव देता है, फ़ैसला आपका। आपकी अनुमति से ही डेटा इस्तेमाल होता है।",
          )}
        </p>
      </div>

      {hookOpen && hook && (
        <Hook
          key={id}
          hook={hook}
          lang={lang}
          onDone={() => {
            setHookOpen(false);
            if (hook.screen !== "foryou") go(hook.screen);
            window.scrollTo({ top: 0 });
          }}
        />
      )}

      {wide && (
        <aside className="chat-panel" aria-label={t("Ask AprilSe", "AprilSe से पूछें")} lang={lang}>
          <Chat persona={persona} lang={lang} ask={ask} inputId="ask-input-panel" />
        </aside>
      )}
    </div>
  );
}
