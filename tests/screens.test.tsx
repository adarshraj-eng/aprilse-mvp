// Renders each screen to HTML and checks the key numbers and states show up.
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Home } from "@/components/Home";
import { bucketsFor, demoSpent } from "@/lib/buckets";
import { Nps } from "@/components/Nps";
import { Payday } from "@/components/Payday";
import { Perks } from "@/components/Perks";
import { Raise } from "@/components/Raise";
import { RegimeScreen } from "@/components/Regime";
import { Save } from "@/components/Save";
import { DashboardCard, Start } from "@/components/Start";
import { Year } from "@/components/Year";
import { TABS, tabOf } from "@/lib/nav";
import { paydaySummary, type Screen } from "@/lib/payday";
import { personaFromSlip } from "@/lib/personas";
import { yearSoFar } from "@/lib/year";
import { samplePersona as getPersona } from "@/lib/sample-persona";

const noop = () => {};
const text = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/&#x27;/g, "'").replace(/\s+/g, " ");

describe("Payday Check", () => {
  it("Riya: every line, the explanation and a green check", () => {
    const riya = getPersona("riya");
    const t = text(renderToStaticMarkup(<Payday persona={riya} summary={paydaySummary(riya)} lang="en" />));
    for (const s of ["AprilSe explains", "Reading your payslip", "Basic Pay", "₹47,500", "Special Allowance", "Provident Fund (PF)", "Income tax (TDS)", "₹89,100", "Tax check: All good", "Show the working"])
      expect(t).toContain(s);
  });

  it("Sunita in Hindi: ESIC explained, no English labels", () => {
    const sunita = getPersona("sunita");
    const t = text(renderToStaticMarkup(<Payday persona={sunita} summary={paydaySummary(sunita)} lang="hi" />));
    expect(t).toContain("आपकी सैलरी स्लिप");
    expect(t).toContain("स्वास्थ्य बीमा");
    expect(t).toContain("₹18,410");
    expect(t).not.toContain("Take-home");
  });

  it("Arjun: amber check about money to save", () => {
    const arjun = getPersona("arjun");
    const t = text(renderToStaticMarkup(<Payday persona={arjun} summary={paydaySummary(arjun)} lang="en" />));
    expect(t).toContain("Tax check: Money to save");
    expect(t).toContain("Fuel Allowance");
  });
});

describe("Raise alert", () => {
  const riya = getPersona("riya");
  const render = (salary: number) =>
    text(renderToStaticMarkup(<Raise persona={riya} lang="en" salary={salary} setSalary={noop} onCut={noop} />));

  it("₹13.5L: crosses the line, ₹74,100 tax, take-home ₹89,100 → ₹99,375", () => {
    const t = render(13_50_000);
    expect(t).toContain("Your appraisal letter: ₹13.5L from April 2027");
    expect(t).toContain("This raise crosses ₹12.75L");
    expect(t).toContain("₹74,100");
    expect(t).toContain("₹89,100");
    expect(t).toContain("₹99,375");
    expect(t).toContain("Cut this ₹74,100 tax");
  });

  it("₹13.4L: warns you'd keep ₹2,600 less than at ₹12.75L", () => {
    const t = render(13_40_000);
    expect(t).toContain("You're in the marginal relief zone");
    expect(t).toContain("you'd keep ₹2,600 less a year than at ₹12.75L");
  });

  it("₹13.45L: end of the zone still keeps ₹2,800 less than at ₹12.75L", () => {
    expect(render(13_45_000)).toContain("you'd keep ₹2,800 less a year than at ₹12.75L");
  });

  it("₹12.5L: still tax-free, no button to cut tax", () => {
    const t = render(12_50_000);
    expect(t).toContain("Still tax-free");
    expect(t).not.toContain("Cut this");
  });
});

describe("Structure check: SmartPerks or NPS", () => {
  const riya = getPersona("riya");
  const render = (props: Partial<Parameters<typeof Nps>[0]> = {}) =>
    text(renderToStaticMarkup(<Nps persona={riya} lang="en" salary={13_50_000} {...props} />));

  it("offers SmartPerks first, then NPS, and compares now with SmartPerks", () => {
    const t = render();
    expect(t).toContain("Tax this year: ₹74,100");
    expect(t.indexOf("SmartPerks: meals, fuel, phone")).toBeLessThan(t.indexOf("Employer NPS, smallest for ₹0 tax"));
    expect(t).toContain("₹75,000 a year · no lock-in");
    expect(t).toContain("₹94,500 a year");
    for (const s of ["Into SmartPerks each month", "₹99,375", "₹99,300", "₹6,250", "Cash in hand falls by ₹75 a month.", "Approve and send to HR"]) expect(t).toContain(s);
    expect(t).toContain("Worked out on 2026-27 rules; Budget 2027 could change them.");
  });

  it("NPS choice explains the lock-in", () => {
    const t = render({ initialChoice: "npsMin" });
    expect(t).toContain("Into NPS each month");
    expect(t).toContain("until you are 60");
  });

  it("HR note for SmartPerks, marked as a mock", () => {
    const t = render({ initialStage: "review" });
    expect(t).toContain("move part of my special allowance into SmartPerks (meals, fuel and phone) from April 2027: ₹6,250 a month (₹75,000 a year)");
    expect(t).toContain("Mock: nothing is sent");
  });

  it("confirms the request was sent", () => {
    const t = render({ initialStage: "sent" });
    expect(t).toContain("Sent to HR");
    expect(t).toContain("APR-1042");
  });

  it("next payslip shows the SmartPerks allowance and ₹0 tax", () => {
    const t = render({ initialStage: "payslip" });
    expect(t).toContain("Payslip, April 2027");
    expect(t).toContain("SmartPerks allowance");
    expect(t).toContain("Tax for the year is now ₹0");
    expect(t).toContain("₹99,300");
  });

  it("next payslip with NPS shows employer NPS", () => {
    const t = render({ initialStage: "payslip", initialChoice: "npsMax" });
    expect(t).toContain("Employer NPS");
    expect(t).toContain("₹97,675");
  });

  it("Sunita: no change needed when tax is already ₹0", () => {
    const t = text(renderToStaticMarkup(<Nps persona={getPersona("sunita")} lang="en" salary={2_40_000} />));
    expect(t).toContain("No change needed");
    expect(t).not.toContain("Approve");
  });

  it("Arjun: ₹25,000 of SmartPerks or NPS takes ₹26,000 tax to ₹0", () => {
    const t = text(renderToStaticMarkup(<Nps persona={getPersona("arjun")} lang="en" salary={13_00_000} />));
    expect(t).toContain("Tax this year: ₹26,000");
    expect(t).toContain("₹25,000 a year");
    expect(t).not.toContain("Worked out on 2026-27 rules");
  });
});

describe("SmartPerks check (Arjun, Phase 2 mock)", () => {
  const arjun = getPersona("arjun");

  it("shows the taxed allowances and what SmartPerks would save", () => {
    const t = text(renderToStaticMarkup(<Perks persona={arjun} lang="en" />));
    for (const s of [
      "SmartPerks check",
      "₹3,500 a month taxed as salary",
      "Fuel allowance",
      "Phone allowance",
      "₹42,000",
      "₹26,000",
      "₹1,00,966",
      "₹99,633",
      "₹1,03,133",
      "You keep ₹2,167 more a month, ₹26,000 a year.",
      "fuel for a vehicle you own",
      "no bills to upload",
      "Switch on in SmartPerks (mock)",
    ])
      expect(t).toContain(s);
  });

  it("confirms the switch", () => {
    const t = text(renderToStaticMarkup(<Perks persona={arjun} lang="en" initialDone />));
    expect(t).toContain("Request sent (mock)");
    expect(t).toContain("Tax for the year: ₹0");
  });

  it("works in Hindi", () => {
    const t = text(renderToStaticMarkup(<Perks persona={arjun} lang="hi" />));
    expect(t).toContain("SmartPerks जाँच");
    expect(t).toContain("ईंधन भत्ता");
  });

  it("Riya has nothing to move", () => {
    expect(text(renderToStaticMarkup(<Perks persona={getPersona("riya")} lang="en" />))).toContain("Nothing to move");
  });
});
describe("Home: one journey, one next step", () => {
  const home = (id: string, extra: Partial<Parameters<typeof Home>[0]> = {}) => {
    const p = getPersona(id);
    return text(renderToStaticMarkup(<Home persona={p} summary={paydaySummary(p)} lang="en" go={noop} {...extra} />));
  };

  it("Arjun: take-home, the SmartPerks step, the tax check and the shortcuts", () => {
    const t = home("arjun");
    for (const s of ["Take-home, December 2026", "₹1,00,966", "Your next step", "₹3,500 a month of allowance taxed as salary", "Show me", "Tax cut looks right", "Should be cut", "Was cut", "For you", "Changed job", "Leaving", "Tax rules"])
      expect(t).toContain(s);
  });

  it("after an approval, Home shows it as done", () => {
    const t = home("riya", { sent: { text: { en: "SmartPerks ₹6,250 a month from April 2027", hi: "" }, ref: "APR-1042" } });
    expect(t).toContain("Done for this month");
    expect(t).toContain("SmartPerks ₹6,250 a month from April 2027");
    expect(t).toContain("Request APR-1042");
  });
});

describe("Save tax: every way to save on one screen", () => {
  const save = (id: string, salary?: number) => {
    const p = getPersona(id);
    return text(
      renderToStaticMarkup(
        <Save persona={p} summary={paydaySummary(p)} lang="en" salary={salary ?? p.annualGross} setSalary={noop} sent={null} onSent={noop} go={noop} onAsk={noop} />,
      ),
    );
  };

  it("Neha: fixing the wrong tax cut comes first, with the note to HR", () => {
    const t = save("neha");
    expect(t).toContain("Fix this first");
    expect(t).toContain("₹1,500 cut that you don't owe");
    expect(t).toContain("Please stop the monthly TDS");
    expect(t.indexOf("fix this first")).toBeLessThan(t.indexOf("No change needed"));
  });

  it("Arjun: SmartPerks for fuel and phone first, other ways folded away", () => {
    const t = save("arjun");
    expect(t).toContain("SmartPerks check");
    expect(t).toContain("Other ways: SmartPerks or NPS");
    expect(t.indexOf("SmartPerks check")).toBeLessThan(t.indexOf("Other ways"));
  });

  it("Riya: switch between today and after the raise", () => {
    const t = save("riya", 13_50_000);
    expect(t).toContain("Today");
    expect(t).toContain("After raise");
    expect(t).toContain("Ways to save on ₹13.5L a year");
    expect(t).toContain("₹75,000 a year · no lock-in");
  });
});

describe("First page: what AprilSe is, with a compact upload up top", () => {
  it("explains AprilSe, shows a sample dashboard from Riya's payslip, and puts a compact upload in the opening section", () => {
    const t = text(renderToStaticMarkup(<Start lang="en" onRead={noop} />));
    for (const s of ["Know your pay.", "Keep more of it.", "Your dashboard appears here", "Upload a payslip or pick a sample", "What AprilSe does", "Reads any payslip", "Checks your tax", "Suggests one step", "Answers your questions", "How it works", "Approve one step", "Upload payslip", "Choose file", "PDF, Word, photo or scan", "Take a photo of your payslip", "Or try a sample:", "Riya", "Arjun", "Neha", "All 10", "Samples are made-up payslips"])
      expect(t).toContain(s);
    expect(t.indexOf("Upload payslip")).toBeLessThan(t.indexOf("What AprilSe does"));
    expect(t).not.toContain("check your payslip");
    // Nothing is preloaded: no sample's numbers until the person picks one.
    expect(t).not.toContain("₹89,100");
    expect(t).not.toContain("Open my dashboard");
  });

  it("after a payslip is read, the card shows its own numbers and opens only on request", () => {
    const arjunSlip = getPersona("arjun").slip;
    const t = text(renderToStaticMarkup(<DashboardCard slips={[arjunSlip]} lang="en" onOpen={noop} />));
    for (const s of ["Your dashboard · Arjun, December 2026", "₹1,00,966", "Pay ₹1,08,333", "Your next step", "₹3,500 a month of allowance taxed as salary", "Tax check: Money to save", "Open my dashboard"])
      expect(t).toContain(s);
    const nov = { ...arjunSlip, month: "November 2026" };
    const many = text(renderToStaticMarkup(<DashboardCard slips={[nov, arjunSlip]} lang="en" onOpen={noop} />));
    expect(many).toContain("Arjun, December 2026 · 2 payslips read, showing the latest");
    expect(text(renderToStaticMarkup(<DashboardCard slips={[arjunSlip]} lang="hi" onOpen={noop} />))).toContain("मेरा डैशबोर्ड खोलें");
  });

  it("works in Hindi", () => {
    const t = text(renderToStaticMarkup(<Start lang="hi" onRead={noop} />));
    for (const s of ["अपनी सैलरी समझें।", "AprilSe क्या करता है", "यह कैसे काम करता है", "आपका डैशबोर्ड यहाँ दिखेगा"]) expect(t).toContain(s);
    expect(t).not.toContain("what AprilSe does");
  });
});

describe("Allowance buckets in Save", () => {
  const props = (id: string) => {
    const p = getPersona(id);
    const plan = bucketsFor(p);
    const spent = plan.kind === "slip" || plan.kind === "suggested" ? demoSpent(plan.buckets) : {};
    return { p, plan, spent };
  };
  const save = (id: string, lang: "en" | "hi" = "en") => {
    const { p, plan, spent } = props(id);
    return text(
      renderToStaticMarkup(
        <Save persona={p} summary={paydaySummary(p)} lang={lang} salary={p.annualGross} setSalary={noop} sent={null} onSent={noop} go={noop} onAsk={noop} buckets={plan} spent={spent} soFar={null} />,
      ),
    );
  };

  it("Save tax shows the buckets with the payments to try, labelled as a demo", () => {
    const t = save("arjun");
    for (const s of ["Allowance buckets", "Phase 2 · demo: spends are made up", "₹1,500 spent · ₹500 left of ₹2,000", "Try a payment", "Pay ₹800 · IndianOil", "Pay ₹299 · Airtel", "Pay ₹340 · Swiggy", "of tax-free allowance is left"])
      expect(t).toContain(s);
  });

  it("Save tax explains suggested buckets and when none are needed, in English and Hindi", () => {
    const meera = save("meera");
    expect(meera).toContain("Suggested from your special allowance");
    expect(meera).toContain("Meals");
    expect(meera).toContain("This split is AprilSe's suggestion");
    expect(save("riya")).toContain("Allowance buckets");
    expect(save("sunita")).not.toContain("Allowance buckets");
    expect(save("arjun", "hi")).toContain("भत्ता बकेट");
  });
});

describe("The four tabs", () => {
  it("has four tabs, and every screen belongs to one", () => {
    expect(TABS.map((t) => t.en)).toEqual(["Home", "My pay", "Save", "Ask"]);
    const all: [Screen, string][] = [["home", "home"], ["foryou", "home"], ["switch", "home"], ["leaving", "home"], ["rules", "home"], ["payslip", "pay"], ["year", "pay"], ["passport", "pay"], ["save", "save"], ["regime", "save"], ["plan", "save"], ["ask", "ask"]];
    for (const [s, tab] of all) expect(tabOf(s).id).toBe(tab);
  });

  it("Year: shows the months added, and the tax cut against the tax due once there are two", () => {
    const p = getPersona("arjun");
    const nov = { ...p.slip, month: "November 2026" };
    const show = (months: (typeof p.slip)[]) =>
      text(renderToStaticMarkup(<Year persona={p} summary={paydaySummary(p)} months={months} year={yearSoFar(months, p.slip)} lang="en" go={noop} add={null} />));
    expect(show([p.slip])).toContain("1 of 12 months added");
    expect(show([p.slip])).toContain("Add another month");
    const two = show([nov, p.slip]);
    for (const s of ["2 of 12 months added", "Due so far", "Cut so far", "Year so far (2026-27)"]) expect(two).toContain(s);
  });

  it("an old-regime payslip is sent to the comparison, not to Cut tax", () => {
    const slip = { ...getPersona("arjun").slip, annualGross: 18_00_000, regime: "old" as const };
    const p = personaFromSlip(slip);
    expect(paydaySummary(p).step?.screen).toBe("regime");
    expect(text(renderToStaticMarkup(<RegimeScreen persona={p} lang="en" onAsk={noop} />))).toContain("Old or new regime");
  });
});
