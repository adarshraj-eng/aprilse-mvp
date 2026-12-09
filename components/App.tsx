"use client";
import { useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { allowanceSoFar, bucketsFor, demoSpent, type Spent } from "@/lib/buckets";
import { groupByPerson, type Entry } from "@/lib/library";
import { paydaySummary, statusLabel, type Screen } from "@/lib/payday";
import type { PayslipRead } from "@/lib/payslip";
import { sortSlips } from "@/lib/payslip-many";
import { personaFromSlip, type Lang } from "@/lib/personas";
import { RULES } from "@/lib/tax";
import { personKey, yearSoFar } from "@/lib/year";
import { Chat, useAsk } from "./Chat";
import { ForYou } from "./ForYou";
import { Home, type SentRequest } from "./Home";
import { Icon, type IconName } from "./Icon";
import { Library } from "./Library";
import { SwaySprout } from "./SwaySprout";
import { useScreenEnter } from "./motion";
import { Payday } from "./Payday";
import { Raise } from "./Raise";
import { Review } from "./Review";
import { Save } from "./Save";
import { Start } from "./Start";
import { pick } from "./ui";

const NAV: { id: Screen; icon: IconName; en: string; hi: string }[] = [
  { id: "foryou", icon: "spark", en: "for you", hi: "आपके लिए" },
  { id: "home", icon: "home", en: "home", hi: "होम" },
  { id: "payslip", icon: "payslip", en: "payslip", hi: "स्लिप" },
  { id: "save", icon: "save", en: "save tax", hi: "टैक्स बचाएँ" },
  { id: "plan", icon: "plan", en: "plan", hi: "प्लान" },
  { id: "ask", icon: "ask", en: "ask", hi: "पूछें" },
];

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

  const [lang, setLang] = useState<Lang>("en");
  // A payslip opens on "for you": SalarySe's products matched to it, before anything else.
  const [screen, setScreen] = useState<Screen>("foryou");
  const [visited, setVisited] = useState<Screen[]>(["foryou"]);
  const [planSalary, setPlanSalary] = useState<number | null>(null);
  const [saveSalary, setSaveSalary] = useState<number | null>(null);
  const [sent, setSent] = useState<SentRequest | null>(null);

  const slip = entries.find((e) => e.id === activeId)?.slip ?? null;
  const persona = useMemo(() => (slip ? personaFromSlip(slip) : null), [slip]);
  const summary = useMemo(() => (persona ? paydaySummary(persona) : null), [persona]);
  // Year so far uses every payslip uploaded for this person, not just the ones being viewed.
  const year = useMemo(() => (slip ? yearSoFar(entries.map((e) => e.slip), slip) : null), [entries, slip]);
  // Allowance buckets from this payslip. Spends are made up for the demo and kept per payslip while the app is open.
  const buckets = useMemo(() => (persona ? bucketsFor(persona) : null), [persona]);
  const soFar = useMemo(() => (slip ? allowanceSoFar(entries.map((e) => e.slip), slip) : null), [entries, slip]);
  const [spentBy, setSpentBy] = useState<Record<string, Spent>>({});
  const spent: Spent =
    persona && buckets && buckets.kind !== "none" && buckets.kind !== "raise" ? (spentBy[persona.id] ?? demoSpent(buckets.buckets)) : {};
  const ask = useAsk(persona, lang);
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
  const hi = lang === "hi";

  const go = (s: Screen) => {
    // On wide screens the chat is always open on the right, so "ask" just moves focus there.
    if (s === "ask" && wide) {
      document.getElementById("ask-input-panel")?.focus();
      return;
    }
    setScreen(s);
    setVisited((v) => (v.includes(s) ? v : [...v, s]));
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
    if (fresh && merged.length === 1) {
      // One payslip: straight to "here's what we read".
      setActiveId(merged[0].id);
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

  const langToggle = (
    <div className="lang" role="group" aria-label="Language">
      <button type="button" aria-pressed={!hi} onClick={() => setLang("en")}>
        EN
      </button>
      <button type="button" aria-pressed={hi} onClick={() => setLang("hi")} lang="hi">
        हिं
      </button>
    </div>
  );
  const wordmark = (
    <span className="wordmark" role="img" aria-label="AprilSe">
      <SwaySprout height={26} />
      <span aria-hidden="true">
        april<span>se</span>
      </span>
    </span>
  );
  const activeLabel = slip ? [slip.name?.split(" ")[0], slip.month].filter(Boolean).join(" · ") : "";

  // ---------- Start, check and the library ----------
  if (stage !== "app" || !persona || !summary || !slip) {
    const shownStage: Stage = stage === "app" ? "library" : stage;
    return (
      <div className="app" data-stage={shownStage}>
        <div className="main-col">
          <header className="topbar">
            {shownStage === "review" ? (
              <button type="button" className="back-button" onClick={startOver}>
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
              <Review persona={persona} notes={notes} lang={lang} onConfirm={() => view([activeId!])} onRetry={startOver} />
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
    foryou: <ForYou key={id} persona={persona} lang={lang} go={go} />,
    home: (
      <Home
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
    payslip: <Payday persona={persona} summary={summary} lang={lang} go={go} />,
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
    ask: null,
  };

  return (
    <div className="app" data-stage="app" data-screen={shown}>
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
          <button type="button" className="ghost small-button" onClick={toLibrary}>
            <Icon name="files" size={18} />
            {t(`All payslips · ${entries.length}`, `सभी स्लिप · ${entries.length}`)}
          </button>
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
              <p className="name">{persona.name || t("Your pay", "आपकी सैलरी")}</p>
            </div>
          </div>
          <button type="button" className={`status-chip status-${summary.colour}`} onClick={() => go("payslip")}>
            <span className="dot" aria-hidden="true" />
            {statusLabel(persona, summary)[lang]}
          </button>
          {langToggle}

          <div className="viewbar">
            <button type="button" className="ghost small-button" onClick={toLibrary}>
              <Icon name="files" size={18} />
              {t(`All payslips · ${entries.length}`, `सभी स्लिप · ${entries.length}`)}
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
              <section key={s} hidden={shown !== s} aria-label={NAV.find((n) => n.id === s)![lang]}>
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

      {wide && (
        <aside className="chat-panel" aria-label={t("Ask AprilSe", "AprilSe से पूछें")} lang={lang}>
          <Chat persona={persona} lang={lang} ask={ask} inputId="ask-input-panel" />
        </aside>
      )}
    </div>
  );
}
