"use client";
import { useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { allowanceSoFar, bucketsFor, demoSpent, type Spent } from "@/lib/buckets";
import { groupByPerson, type Entry } from "@/lib/library";
import { hookFor } from "@/lib/hook";
import { baseLang, isUiLang, LANGS, type UiLang } from "@/lib/langs";
import { TABS, tabOf } from "@/lib/nav";
import { paydaySummary, type Screen } from "@/lib/payday";
import type { PayslipRead } from "@/lib/payslip";
import { sortSlips } from "@/lib/payslip-many";
import type { Place } from "@/lib/places";
import { personaFromSlip } from "@/lib/personas";
import { RULES } from "@/lib/tax";
import { monthsSoFar, personKey, yearSoFar } from "@/lib/year";
import { Chat, useAsk } from "./Chat";
import { ForYou } from "./ForYou";
import { Home, type SentRequest } from "./Home";
import { Hook } from "./Hook";
import { Icon } from "./Icon";
import { Leaving } from "./Leaving";
import { Passport } from "./Passport";
import { PasswordDialog } from "./PasswordDialog";
import { Rulebook } from "./Rulebook";
import { Library } from "./Library";
import { Switch, SwitchBanner } from "./Switch";
import { SwaySprout } from "./SwaySprout";
import { useScreenEnter } from "./motion";
import { Payday } from "./Payday";
import { Raise } from "./Raise";
import { RegimeScreen } from "./Regime";
import { Review } from "./Review";
import { Save } from "./Save";
import { Start } from "./Start";
import { Translator } from "./Translator";
import { RuleContext, Segments, pick } from "./ui";
import { Year } from "./Year";

/** Names of every screen, for the screen's label. */
const SCREEN_NAME: Record<Screen, { en: string; hi: string }> = {
  home: { en: "Home", hi: "होम" },
  payslip: { en: "Your payslip", hi: "आपकी सैलरी स्लिप" },
  year: { en: "Your year", hi: "आपका साल" },
  passport: { en: "Tax Passport", hi: "टैक्स पासपोर्ट" },
  save: { en: "Cut tax", hi: "टैक्स घटाएँ" },
  regime: { en: "Old or new regime", hi: "पुरानी या नई व्यवस्था" },
  plan: { en: "Plan a raise", hi: "बढ़ोतरी की योजना" },
  ask: { en: "Ask", hi: "पूछें" },
  foryou: { en: "For you", hi: "आपके लिए" },
  switch: { en: "Changed jobs this year", hi: "इस साल नौकरी बदली" },
  leaving: { en: "Leaving this job", hi: "यह नौकरी छोड़ रहे हैं" },
  rules: { en: "Rulebook", hi: "नियम" },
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
  const [error, setError] = useState<string | null>(null);
  const add = async (list: FileList | null) => {
    const files = [...(list ?? [])].slice(0, 24);
    if (!files.length || busy) return;
    setError(null);
    setBusy({ en: "Reading…", hi: "पढ़ रहे हैं…" });
    try {
      const { readFiles } = await import("@/lib/read-file");
      const r = await readFiles(files, setBusy);
      onRead(r.slips, r.notes);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(null);
    }
  };
  return (
    <>
    <label className={`upload-button${error ? " upload-error" : ""}`} data-busy={busy !== null || error !== null || undefined} title={t("Upload a payslip: PDF, Word, photo or scan", "सैलरी स्लिप अपलोड करें: PDF, Word, फ़ोटो या स्कैन")}>
      <input type="file" multiple className="visually-hidden" disabled={busy !== null} onChange={(e) => { add(e.target.files); e.target.value = ""; }} />
      <Icon name="upload" size={18} />
      <span>{busy ? busy[lang] : error ? t("Couldn't read, try again", "पढ़ा नहीं गया, फिर कोशिश करें") : t("Upload payslip", "स्लिप अपलोड करें")}</span>
    </label>
    {error && (
      <p className="error upload-why" role="alert">
        {error}
        <button type="button" className="link-button" onClick={() => setError(null)}>
          {t("Close", "बंद करें")}
        </button>
      </p>
    )}
    </>
  );
}

type Stage = "start" | "review" | "library" | "app";
/** A place the person was at, so Back can return to it. */
type Stop = { stage: Stage; screen: Screen };

/** Brings a section into view once its screen has settled, and lights it up briefly. */
function landOn(anchor: string) {
  const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  setTimeout(
    () => {
      const at = document.getElementById(anchor);
      const el = at?.closest<HTMLElement>("section, details") ?? at;
      if (!el) return;
      // A folded section opens first, so there is something to land on.
      for (let d = el.closest("details"); d; d = d.parentElement?.closest("details") ?? null) d.open = true;
      el.classList.add("landed");
      el.scrollIntoView({ behavior: calm ? "auto" : "smooth", block: "start" });
      setTimeout(() => el.classList.remove("landed"), 1_900);
    },
    calm ? 60 : 420,
  );
}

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
  const [screen, setScreen] = useState<Screen>("home");
  // Every place visited, from the start screen on, so Back works everywhere (and so does the phone's own back button).
  const [trail, setTrail] = useState<Stop[]>([]);
  /** The rule to show open in the rulebook. */
  const [ruleOpen, setRuleOpen] = useState<string | null>(null);
  // The full-screen hook after "Looks right", before it shrinks into the header pill.
  const [hookOpen, setHookOpen] = useState(false);
  const [visited, setVisited] = useState<Screen[]>(["home"]);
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
  const months = useMemo(() => (slip ? monthsSoFar(entries.map((e) => e.slip), slip) : []), [entries, slip]);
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

  /** Remembers where the person is before moving on. The browser gets a step too, for its own back button. */
  const leave = () => {
    setTrail((h) => [...h, { stage, screen }].slice(-40));
    window.history.pushState({ aprilse: true }, "");
  };
  const goStage = (s: Stage) => {
    if (s === stage) return;
    leave();
    setStage(s);
    window.scrollTo({ top: 0 });
  };
  /** One step back: out of the CA flow, to the last place, or to the screen before this one. */
  const stepBack = () => {
    if (ask.ca) return ask.closeCa();
    setHookOpen(false);
    const last = trail[trail.length - 1];
    if (last) {
      setTrail((h) => h.slice(0, -1));
      setStage(last.stage);
      setScreen(last.screen);
    } else if (stage === "app") setStage(entries.length > 1 ? "library" : "review");
    else if (stage !== "start") setStage("start");
    window.scrollTo({ top: 0 });
  };
  // The phone's back gesture and the browser's back button do the same as Back on screen.
  const stepBackRef = useRef(stepBack);
  useEffect(() => {
    stepBackRef.current = stepBack;
  });
  useEffect(() => {
    const onPop = () => stepBackRef.current();
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);
  const back = () => {
    if (!ask.ca && trail.length && window.history.state?.aprilse) window.history.back();
    else stepBack();
  };

  const go = (s: Screen) => {
    // On wide screens the chat is always open on the right, so "ask" just moves focus there.
    if (s === "ask" && wide) {
      document.getElementById("ask-input-panel")?.focus();
      return;
    }
    if (s !== screen) leave();
    setScreen(s);
    setVisited((v) => (v.includes(s) ? v : [...v, s]));
    window.scrollTo({ top: 0 });
  };
  /** Opens the rulebook with one rule open. */
  const openRule = (id: string) => {
    setRuleOpen(id);
    go("rules");
    landOn(`rule-${id}`);
  };
  /** Opens the screen a chat answer pointed to, at the right section. */
  const openPlace = (p: Place) => {
    if (p.screen === "ca") return ask.talkToCa();
    setRuleOpen(null);
    go(p.screen);
    if (p.anchor) landOn(p.anchor);
  };
  const askAbout = (question: string, chipId?: string) => {
    ask.send(question, chipId);
    if (!wide) go("ask");
  };
  // A different payslip starts its checks afresh; the chat starts again too, as its facts change.
  const resetChecks = () => {
    setScreen("home");
    setVisited(["home"]);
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
      goStage("review");
    } else if (!fresh && one) {
      // One more payslip added from the header: check it first, like the first one.
      resetChecks();
      setActiveId(one.id);
      goStage("review");
    } else goStage("library");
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
    setTrail([]);
    setStage("start");
  };
  /** Shows the picked payslips, grouped by person, latest month first. The rest stay in the library. `first` is the one to open on. */
  const view = (ids: string[], first?: string) => {
    const order = groupByPerson(entries.filter((e) => ids.includes(e.id))).flatMap((g) => g.entries.map((e) => e.id));
    if (!order.length) return;
    resetChecks();
    setViewing(order);
    setActiveId(first && order.includes(first) ? first : order[0]);
    goStage("app");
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
        <PasswordDialog lang={lang} />
        <div className="main-col">
          <header className="topbar">
            {shownStage === "start" ? (
              wordmark
            ) : (
              <button type="button" className="back-button" onClick={back}>
                <Icon name="back" />
                {t("Back", "वापस")}
              </button>
            )}
            <span style={{ flex: 1 }} />
            {shownStage === "start" && entries.length > 0 && (
              <button type="button" className="ghost small-button" onClick={() => goStage("library")}>
                <Icon name="files" size={18} />
                {t(`My payslips · ${entries.length}`, `मेरी स्लिप · ${entries.length}`)}
              </button>
            )}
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
                onConfirm={() => view(entries.length > 1 ? [...new Set([activeId!, ...viewing])] : [activeId!], activeId!)}
                onCorrect={(fixed) => {
                  resetChecks();
                  setEntries((es) => es.map((e) => (e.id === activeId ? { ...e, slip: fixed, colour: paydaySummary(personaFromSlip(fixed)).colour } : e)));
                }}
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
                onView={(ids) => view(ids)}
                onDelete={remove}
                onAdd={(read, readNotes) => addSlips(read, readNotes, false)}
                onStartOver={startOver}
                onBack={viewing.length && activeId ? { label: activeLabel, go: () => goStage("app") } : undefined}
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
  const toLibrary = () => goStage("library");
  const tab = tabOf(shown);

  const tabs: Record<Screen, ReactNode> = {
    foryou: (
      <>
        <SwitchBanner persona={persona} lang={lang} go={go} />
        <ForYou key={id} persona={persona} lang={lang} go={go} />
      </>
    ),
    home: (
      <Home banner={<SwitchBanner persona={persona} lang={lang} go={go} />} persona={persona} summary={summary} lang={lang} go={go} sent={sent} />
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
    year: (
      <Year persona={persona} summary={summary} months={months} year={year} lang={lang} go={go} add={<UploadButton lang={lang} onRead={(read, readNotes) => addSlips(read, readNotes, false)} />} />
    ),
    regime: <RegimeScreen key={id} persona={persona} lang={lang} onAsk={askAbout} />,
    plan: (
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
    rules: <Rulebook key={ruleOpen ?? "all"} persona={persona} lang={lang} openRule={ruleOpen} onAsk={askAbout} />,
    ask: null,
  };

  return (
    <RuleContext.Provider value={openRule}>
    <div className="app" data-stage="app" data-screen={shown}>
      <Translator lang={uiLang} names={names} />
      <PasswordDialog lang={lang} />
      <a className="skip-link" href="#content">
        {t("Skip to content", "सामग्री पर जाएँ")}
      </a>
      <nav className="nav" aria-label={t("Main", "मुख्य")}>
        <div className="nav-brand">{wordmark}</div>
        <ul className="nav-items">
          {TABS.map((n) => (
            <li key={n.id}>
              <button
                type="button"
                className="nav-item"
                data-panel={n.id === "ask" ? "true" : undefined}
                aria-current={tab.id === n.id ? "page" : undefined}
                onClick={() => go(n.parts[0].screen)}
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
          <button type="button" className="back-button icon-back" onClick={back} aria-label={t("Back", "वापस")}>
            <Icon name="back" />
            <span className="back-label">{t("Back", "वापस")}</span>
          </button>
          <button type="button" className="topbar-title" onClick={toLibrary} title={t("My payslips", "मेरी स्लिप")}>
            <span className="avatar" aria-hidden="true">
              {(persona.slip.name ?? "Me")
                .split(" ")
                .map((w) => w[0])
                .slice(0, 2)
                .join("")
                .toUpperCase()}
            </span>
            <span className="topbar-who">
              <span className="name" translate={persona.name ? "no" : undefined}>
                {persona.name || t("Your pay", "आपकी सैलरी")}
              </span>
              <span className="hello">
                {persona.month}
                <Icon name="down" size={12} />
              </span>
            </span>
            <span className="visually-hidden">{t(`My payslips · ${entries.length}`, `मेरी स्लिप · ${entries.length}`)}</span>
          </button>
          <UploadButton lang={lang} onRead={(read, readNotes) => addSlips(read, readNotes, false)} />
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

        {tab.parts.length > 1 && (
          <Segments
            label={tab[lang]}
            items={tab.parts.map((p) => ({ id: p.screen, name: p[lang] }))}
            value={shown}
            onPick={go}
          />
        )}
        <main className="screen" id="content" ref={screenRef} lang={lang}>
          {(Object.keys(tabs) as Screen[])
            .filter((s) => s !== "ask" && (visited.includes(s) || s === shown))
            .map((s) => (
              // Each place keeps its state when you switch away and come back.
              <section key={s} hidden={shown !== s} aria-label={SCREEN_NAME[s][lang]}>
                {tabs[s]}
              </section>
            ))}
          {screen === "ask" && !wide && <Chat persona={persona} lang={lang} ask={ask} inputId="ask-input-page" onOpen={openPlace} />}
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
          // The button promised to show something, so go there; Home is one step back.
          onLeave={() => go(hook.screen)}
          onDone={() => setHookOpen(false)}
        />
      )}

      {wide && (
        <aside className="chat-panel" aria-label={t("Ask AprilSe", "AprilSe से पूछें")} lang={lang}>
          <Chat persona={persona} lang={lang} ask={ask} inputId="ask-input-panel" onOpen={openPlace} />
        </aside>
      )}
    </div>
    </RuleContext.Provider>
  );
}
