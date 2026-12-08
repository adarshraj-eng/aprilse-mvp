"use client";
import { useMemo, useState, useSyncExternalStore, type ReactNode } from "react";
import { paydaySummary, type Screen } from "@/lib/payday";
import type { PayslipRead } from "@/lib/payslip";
import { personaFromSlip, type Lang } from "@/lib/personas";
import { RULES } from "@/lib/tax";
import { yearSoFar } from "@/lib/year";
import { Chat, useAsk } from "./Chat";
import { Home, type SentRequest } from "./Home";
import { Icon, type IconName } from "./Icon";
import { useScreenEnter } from "./motion";
import { Payday } from "./Payday";
import { Raise } from "./Raise";
import { Review } from "./Review";
import { Save } from "./Save";
import { Start } from "./Start";
import { pick } from "./ui";

const NAV: { id: Screen; icon: IconName; en: string; hi: string }[] = [
  { id: "home", icon: "home", en: "home", hi: "होम" },
  { id: "payslip", icon: "payslip", en: "payslip", hi: "स्लिप" },
  { id: "save", icon: "save", en: "save tax", hi: "टैक्स बचाएँ" },
  { id: "plan", icon: "plan", en: "plan", hi: "प्लान" },
  { id: "ask", icon: "ask", en: "ask", hi: "पूछें" },
];

const STATUS_SHORT = {
  green: { en: "tax ok", hi: "टैक्स ठीक" },
  amber: { en: "money to save", hi: "पैसा बचेगा" },
  red: { en: "check tax cut", hi: "टैक्स जाँचें" },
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

export function App() {
  // Every payslip read from the files, latest month first, and the one being looked at.
  const [slips, setSlips] = useState<PayslipRead[]>([]);
  const [active, setActive] = useState(0);
  const [notes, setNotes] = useState<string[]>([]);
  const slip = slips[active] ?? null;
  const [confirmed, setConfirmed] = useState(false);
  const [lang, setLang] = useState<Lang>("en");
  const [screen, setScreen] = useState<Screen>("home");
  const [visited, setVisited] = useState<Screen[]>(["home"]);
  const [planSalary, setPlanSalary] = useState<number | null>(null);
  const [saveSalary, setSaveSalary] = useState<number | null>(null);
  const [sent, setSent] = useState<SentRequest | null>(null);
  const persona = useMemo(() => (slip ? personaFromSlip(slip) : null), [slip]);
  const summary = useMemo(() => (persona ? paydaySummary(persona) : null), [persona]);
  const year = useMemo(() => (slip ? yearSoFar(slips, slip) : null), [slips, slip]);
  const ask = useAsk(persona, lang);
  const wide = useMedia("(min-width: 1320px) and (min-height: 541px)");
  const stage = !persona ? "start" : confirmed ? "app" : "review";
  const screenRef = useScreenEnter(`${persona?.id ?? "none"}-${stage}-${screen}`);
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
  const reset = () => {
    setScreen("home");
    setVisited(["home"]);
    setPlanSalary(null);
    setSaveSalary(null);
    setSent(null);
    ask.reset();
  };
  const loadSlips = (read: PayslipRead[], readNotes: string[]) => {
    reset();
    setSlips(read);
    setActive(0);
    setNotes(readNotes);
    setConfirmed(false);
  };
  const changeSlip = () => {
    reset();
    setSlips([]);
    setNotes([]);
    setConfirmed(false);
  };
  // Switching month starts that month's checks afresh; the chat starts again too, as its facts change.
  const pickMonth = (i: number) => {
    reset();
    setActive(i);
  };
  const monthSwitch =
    slips.length > 1 ? (
      <label className="month-switch">
        <span className="visually-hidden">{t("Payslip month", "स्लिप का महीना")}</span>
        <select value={active} onChange={(e) => pickMonth(Number(e.target.value))}>
          {slips.map((s, i) => (
            <option key={`${s.month}-${i}`} value={i}>
              {s.month ?? t(`Payslip ${i + 1}`, `स्लिप ${i + 1}`)}
            </option>
          ))}
        </select>
      </label>
    ) : null;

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
    <span className="wordmark" aria-label="AprilSe">
      april<span>se</span>
    </span>
  );

  // ---------- Start and check ----------
  if (!persona || !summary || !confirmed) {
    return (
      <div className="app" data-stage={stage}>
        <div className="main-col">
          <header className="topbar">
            {stage === "review" ? (
              <button type="button" className="back-button" onClick={changeSlip}>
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
            {!persona ? (
              <Start lang={lang} onRead={loadSlips} />
            ) : (
              <Review
                persona={persona}
                slips={slips}
                notes={notes}
                year={year}
                lang={lang}
                onConfirm={() => setConfirmed(true)}
                onRetry={changeSlip}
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
  const tabs: Record<Screen, ReactNode> = {
    home: (
      <Home
        persona={persona}
        summary={summary}
        lang={lang}
        go={go}
        seenPayslip={visited.includes("payslip")}
        sent={sent}
        year={year}
        onChangeSlip={changeSlip}
        onAsk={askAbout}
      />
    ),
    payslip: <Payday persona={persona} summary={summary} lang={lang} go={go} onAsk={askAbout} />,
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
    <div className="app" data-stage="app">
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
          <button type="button" className="ghost small-button" onClick={changeSlip}>
            <Icon name="swap" size={18} />
            {t("Change payslip", "स्लिप बदलें")}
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
          {monthSwitch}
          <button type="button" className={`status-chip status-${summary.colour}`} onClick={() => go("payslip")}>
            <span className="dot" aria-hidden="true" />
            {STATUS_SHORT[summary.colour][lang]}
          </button>
          {langToggle}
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
