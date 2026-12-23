// Ask AprilSe extras: Google Search grounding, attachments, reply languages, the chat's number check,
// and the Talk to a CA flow with its case brief. Gemini is mocked; no real AI call is made.
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { generateContent } = vi.hoisted(() => ({ generateContent: vi.fn() }));
vi.mock("@google/genai", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@google/genai")>();
  return {
    ...actual,
    GoogleGenAI: class {
      models = { generateContent };
    },
  };
});

import { POST as chat } from "@/app/api/chat/route";
import { CaFlow } from "@/components/CaFlow";
import { Chat, type Ask } from "@/components/Chat";
import { MODELS, askGemini, groundingOf, systemPrompt } from "@/lib/ai";
import { ATTACHMENT_ONLY, allChipsFor, attachmentFallback } from "@/lib/answers";
import { parseAttachments, parseReplyLang } from "@/lib/api-types";
import {
  CA_TOPICS,
  caBrief,
  caRef,
  demoSlots,
  descriptionHint,
  prefillDescription,
  slotLabel,
  suggestTopic,
  type CaBrief,
  type CaDraft,
} from "@/lib/ca-brief";
import { STATUTORY_AMOUNTS, buildFacts, replyUnknownAmounts } from "@/lib/facts";
import { rupees } from "@/lib/format";
import { paydaySummary } from "@/lib/payday";
import { samplePersona as getPersona } from "@/lib/sample-persona";
import { SAMPLE_SLIPS } from "@/lib/samples";

const PDF = "JVBERi0xLjQK"; // "%PDF-1.4\n"
const JPG = "/9j/4AAQSkZJRg==";

type Call = { model: string; contents: { role: string; parts: Record<string, unknown>[] }[]; config: Record<string, unknown> };
const calls = () => generateContent.mock.calls.map(([c]) => c as Call);

/** A Gemini reply as the SDK returns it, optionally with Google Search grounding. */
function reply(text: string, grounding?: Record<string, unknown>) {
  return { text, candidates: [{ finishReason: "STOP", content: { role: "model", parts: [{ text }] }, ...(grounding ? { groundingMetadata: grounding } : {}) }] };
}
const busy = () => Object.assign(new Error("RESOURCE_EXHAUSTED"), { status: 429 });

let ip = 0;
const post = (body: unknown) =>
  new Request("http://test/api/chat", {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-forwarded-for": `10.0.0.${++ip}` },
    body: JSON.stringify(body),
  });
const riya = getPersona("riya");
const ask = (text: string, extra: Record<string, unknown> = {}) => post({ payslip: riya.slip, lang: "en", messages: [{ role: "user", text }], ...extra });

beforeEach(() => {
  generateContent.mockReset();
  process.env.GEMINI_API_KEY = "test-key";
  vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  delete process.env.GEMINI_API_KEY;
  vi.restoreAllMocks();
});

describe("Google Search grounding", () => {
  it("asks with the googleSearch tool first, and reads sources and supported segments", async () => {
    const text = "Under the old regime, 80C goes up to ₹1,50,000. The late fee is ₹5,000.";
    const second = "The late fee is ₹5,000.";
    const start = new TextEncoder().encode(text.slice(0, text.indexOf(second))).length;
    generateContent.mockResolvedValueOnce(
      reply(text, {
        groundingChunks: [
          { web: { uri: "https://www.incometax.gov.in/a", title: "incometax.gov.in" } },
          { web: { uri: "https://www.incometax.gov.in/b", title: "incometax.gov.in" } },
          { web: { uri: "http://insecure.example/x", title: "insecure" } },
          { web: { uri: "https://cleartax.in/s/80c", title: "cleartax.in" } },
        ],
        groundingSupports: [
          // Offsets are in UTF-8 bytes (₹ is three bytes), with no segment text, as the API may send them.
          { segment: { partIndex: 0, startIndex: start, endIndex: start + new TextEncoder().encode(second).length }, groundingChunkIndices: [0] },
          { segment: { text: "nothing here" }, groundingChunkIndices: [9] },
        ],
      }),
    );
    const r = await askGemini("sys", [{ role: "user", parts: [{ text: "q" }] }], { search: true });
    expect(calls()[0].config.tools).toEqual([{ googleSearch: {} }]);
    expect(r).toMatchObject({
      text,
      model: MODELS[0],
      sources: [
        { title: "incometax.gov.in", url: "https://www.incometax.gov.in/a" },
        { title: "cleartax.in", url: "https://cleartax.in/s/80c" },
      ],
      grounded: [second],
    });
  });

  it("if the search call fails, asks the same model again without search, then later models skip it", async () => {
    generateContent
      .mockRejectedValueOnce(Object.assign(new Error("Search grounding is not supported."), { status: 400 }))
      .mockResolvedValueOnce(reply("Your tax this year is ₹0."));
    const r = await askGemini("sys", [{ role: "user", parts: [{ text: "q" }] }], { search: true });
    expect(r).toMatchObject({ text: "Your tax this year is ₹0.", sources: [], grounded: [] });
    expect(calls().map((c) => [c.model, Boolean(c.config.tools)])).toEqual([
      [MODELS[0], true],
      [MODELS[0], false],
    ]);
  });

  it("over quota with search and without: moves to the next model, without search", async () => {
    generateContent.mockRejectedValueOnce(busy()).mockRejectedValueOnce(busy()).mockResolvedValueOnce(reply("ok"));
    await askGemini("sys", [{ role: "user", parts: [{ text: "q" }] }], { search: true });
    expect(calls().map((c) => [c.model, Boolean(c.config.tools)])).toEqual([
      [MODELS[0], true],
      [MODELS[0], false],
      [MODELS[1], false],
    ]);
  });

  it("a slow search call is cut off and retried without search, inside the time budget", async () => {
    generateContent
      .mockImplementationOnce(
        ({ config }: Call) =>
          new Promise((_, reject) => (config.abortSignal as AbortSignal).addEventListener("abort", () => reject(new Error("aborted")))),
      )
      .mockResolvedValueOnce(reply("ok"));
    const r = await askGemini("sys", [{ role: "user", parts: [{ text: "q" }] }], { search: true, perModelMs: 30, timeoutMs: 5_000 });
    expect(r).toMatchObject({ text: "ok" });
    expect(calls().map((c) => Boolean(c.config.tools))).toEqual([true, false]);
  });

  it("without the search option (payslip explanations), no tool is sent", async () => {
    generateContent.mockResolvedValueOnce(reply("ok"));
    await askGemini("sys", [{ role: "user", parts: [{ text: "q" }] }]);
    expect(calls()[0].config.tools).toBeUndefined();
  });

  it("groundingOf copes with no metadata", () => {
    expect(groundingOf(undefined)).toEqual({ sources: [], grounded: [] });
  });
});

describe("the chat's number check", () => {
  const facts = buildFacts(riya);
  it("allows amounts fixed by the tax rules", () => {
    for (const n of [75_000, 50_000, 1_50_000, 12_00_000, 12_75_000, 25_000, 2_00_000, 60_000]) expect(STATUTORY_AMOUNTS).toContain(n);
    expect(replyUnknownAmounts("80C goes up to ₹1.5 lakh, and the standard deduction is ₹75,000.", { facts, userWords: "" })).toEqual([]);
  });
  it("allows amounts in a reply segment a web source supports, and nothing else", () => {
    const text = "The late fee for filing after the due date is ₹5,000. Your tax is ₹71,000.";
    expect(replyUnknownAmounts(text, { facts, userWords: "", grounded: ["The late fee for filing after the due date is ₹5,000."] })).toEqual([71_000]);
    expect(replyUnknownAmounts(text, { facts, userWords: "" })).toEqual([5_000, 71_000]);
  });
});

describe("chat route: search, sources, attachments and languages", () => {
  it("returns the web sources with a grounded answer, and amounts the sources support pass the check", async () => {
    const text = "A new PAN card takes about two weeks. It costs ₹107.";
    generateContent.mockResolvedValueOnce(
      reply(text, {
        groundingChunks: [{ web: { uri: "https://www.incometax.gov.in/due-dates", title: "incometax.gov.in" } }],
        groundingSupports: [{ segment: { text: "It costs ₹107." }, groundingChunkIndices: [0] }],
      }),
    );
    const j = await (await chat(ask("What does a new PAN card cost?"))).json();
    expect(j).toEqual({ reply: text, source: "ai", sources: [{ title: "incometax.gov.in", url: "https://www.incometax.gov.in/due-dates" }] });
    const sys = String(calls()[0].config.systemInstruction);
    expect(sys).toContain("check it with Google Search");
    expect(sys).toContain("'Talk to a CA' button");
  });

  it("the same amount with no web support falls back to the pre-written answer", async () => {
    generateContent.mockResolvedValueOnce(reply("It costs ₹107."));
    const j = await (await chat(ask("What does a new PAN card cost?"))).json();
    expect(j.source).toBe("fallback");
    expect(j.reason).toBe("number-check");
  });

  it("a question the rulebook covers is answered from it, without a web search", async () => {
    generateContent.mockResolvedValueOnce(reply("File by 31 July. Filing late costs a fee of ₹5,000.\nNEXT: How do I file? | Talk to a CA\nSHOW: none\nRULES: late-revised-updated"));
    const j = await (await chat(ask("When is the ITR due and what if I'm late?"))).json();
    expect(j).toMatchObject({ source: "ai", reply: "File by 31 July. Filing late costs a fee of ₹5,000.", options: ["How do I file?", "Talk to a CA"] });
    expect(j).not.toHaveProperty("rules"); // the rulebook stays behind the answer
    const sys = String(calls()[0].config.systemInstruction);
    expect(sys).toContain("[late-revised-updated]");
    expect(sys).not.toContain("check it with Google Search");
  });

  it("sends attachments to Gemini as inline data, just before the question", async () => {
    generateContent.mockResolvedValueOnce(reply("Your screenshot shows the TDS line; it matches your payslip."));
    const res = await chat(
      ask("Is this TDS right?", {
        attachments: [
          { name: "form16.pdf", mimeType: "application/pdf", data: PDF },
          { name: "shot.jpg", mimeType: "image/jpeg", data: JPG },
        ],
      }),
    );
    expect((await res.json()).source).toBe("ai");
    const parts = calls()[0].contents.at(-1)!.parts;
    expect(parts).toEqual([
      { inlineData: { mimeType: "application/pdf", data: PDF } },
      { inlineData: { mimeType: "image/jpeg", data: JPG } },
      { text: "Is this TDS right?" },
    ]);
    expect(String(calls()[0].config.systemInstruction)).toContain("The employee attached 2 files");
  });

  it("without live AI, says plainly that reading attachments needs it, then answers the words", async () => {
    delete process.env.GEMINI_API_KEY;
    const j = await (await chat(ask("Should I pick the old tax regime?", { attachments: [{ name: "a.pdf", mimeType: "application/pdf", data: PDF }] }))).json();
    expect(j.source).toBe("fallback");
    expect(j.reply).toMatch(/^Reading attachments needs live AI/);
    expect(j.reply).toContain("Stay on the new regime");
    const only = await (await chat(ask(ATTACHMENT_ONLY.en, { attachments: [{ name: "a.pdf", mimeType: "application/pdf", data: PDF }] }))).json();
    expect(only.reply).toContain("Type your question in words");
  });

  it("rejects attachments of the wrong kind or size", async () => {
    for (const attachments of [
      [{ name: "a.exe", mimeType: "application/x-msdownload", data: PDF }],
      [{ name: "a.pdf", mimeType: "application/pdf", data: "not base64!" }],
      [1, 2, 3],
    ])
      expect((await chat(ask("hi", { attachments }))).status).toBe(400);
  });

  it("answers in the reply language, and rejects one the app doesn't offer", async () => {
    generateContent.mockResolvedValueOnce(reply("உங்கள் வரி ₹0."));
    const j = await (await chat(ask("Do I have to pay income tax?", { replyLang: "ta" }))).json();
    expect(j.source).toBe("ai");
    const sys = String(calls()[0].config.systemInstruction);
    expect(sys).toContain("Reply in simple Tamil");
    expect(sys).toContain("Western digits");
    expect((await chat(ask("hi", { replyLang: "xx" }))).status).toBe(400);
  });
});

describe("input checks", () => {
  it("parses attachments", () => {
    expect(parseAttachments(undefined)).toEqual([]);
    expect(parseAttachments([{ name: "  my <b>slip</b>.pdf ", mimeType: "application/pdf", data: PDF }])).toEqual([
      { name: "my b slip /b .pdf", mimeType: "application/pdf", data: PDF },
    ]);
    // Each file under 3 MB, and both together under the request limit.
    expect(parseAttachments([{ name: "big.pdf", mimeType: "application/pdf", data: "A".repeat(4_200_000) }])).toBeNull();
    const half = { name: "x.pdf", mimeType: "application/pdf", data: "A".repeat(2_266_668) };
    expect(parseAttachments([half])).toHaveLength(1);
    expect(parseAttachments([half, half])).toBeNull();
    expect(parseAttachments([half, half, half])).toBeNull();
  });
  it("parses the reply language", () => {
    expect(parseReplyLang(undefined)).toBeUndefined();
    expect(parseReplyLang("bn")).toBe("bn");
    expect(parseReplyLang("fr")).toBeNull();
  });
  it("the prompt for payslip explanations has no search line, and Hindi stays Hindi", () => {
    const p = systemPrompt("FACTS", "hi");
    expect(p).not.toContain("Google Search");
    expect(p).toContain("Reply in simple Hindi");
    expect(systemPrompt("FACTS", "en", { replyLang: "hi" })).toContain("Reply in simple Hindi");
  });
  it("the attachment fallback, in Hindi too", () => {
    expect(attachmentFallback(riya, "Explain my payslip", "hi", "unavailable", "explain-slip")).toMatch(/^अटैचमेंट पढ़ने के लिए लाइव AI चाहिए/);
    expect(attachmentFallback(riya, "Explain my payslip", "en", "unchecked")).toMatch(/^I read your file, but my answer had numbers/);
  });
});

describe("Talk to a CA: topics, times and the case brief", () => {
  const neha = getPersona("neha");

  it("offers three working days after today, three times each, skipping the weekend", () => {
    const slots = demoSlots(new Date(2026, 11, 11)); // a Friday
    expect([...new Set(slots.map((s) => s.day))]).toEqual(["2026-12-14", "2026-12-15", "2026-12-16"]);
    expect(slots).toHaveLength(9);
    expect([...new Set(demoSlots(new Date(2026, 11, 9)).map((s) => s.day))]).toEqual(["2026-12-10", "2026-12-11", "2026-12-14"]);
    const label = slotLabel(slots[0], "en");
    expect(label.day).toMatch(/Mon.*14.*Dec/);
    expect(label.time).toMatch(/^10:00\s?am$/i);
  });

  it("nudges for a fuller description, and fills it in from the chat", () => {
    expect(descriptionHint("tax wrong", "en")).toBe("Add a little more: what happened, which month, what amount?");
    expect(descriptionHint("My December payslip cut ₹1,500 tax but I owe none", "en")).toBeNull();
    expect(prefillDescription(["one", "two", "three"])).toBe("two three");
    expect(suggestTopic(paydaySummary(neha), [])).toBe("tax-cut");
    expect(suggestTopic(paydaySummary(riya), ["explain-slip", "old-regime"])).toBe("regime");
    expect(suggestTopic(paydaySummary(riya), [])).toBeNull();
    expect(CA_TOPICS.map((c) => c.en)).toEqual([
      "Tax cut looks wrong",
      "Old or new regime",
      "Notice from the tax department",
      "Filing my return",
      "Job change",
      "Something else",
    ]);
  });

  const briefText = (b: CaBrief) =>
    [b.title, b.demoNote, ...b.about.flatMap((r) => [r.label, r.value]), ...b.found, ...b.checked, ...b.question.flatMap((r) => [r.label, r.value]), ...b.chatQuestions, ...b.lookFirst, b.footer].join("\n");

  it("Neha: the brief has her payslip, the tax check, her question, and what to look at first", () => {
    const slot = demoSlots(new Date(2026, 11, 11))[0];
    const b = caBrief(neha, paydaySummary(neha), {
      topic: "tax-cut",
      description: "₹1,500 tax was cut in December though my salary is under ₹12.75L.",
      attachments: ["december-slip.pdf"],
      chatQuestions: ["Why was ₹1,500 tax cut when I owe none?"],
      slot,
      lang: "en",
    });
    const rows = Object.fromEntries(b.about.map((r) => [r.label, r.value]));
    expect(rows["First name"]).toBe("Neha");
    expect(rows["Payslip month"]).toBe("December 2026");
    expect(rows["Annual salary"]).toContain(rupees(neha.annualGross));
    expect(rows["Monthly take-home"]).toBe(rupees(paydaySummary(neha).takeHome));
    expect(rows["Tax cut this month"]).toBe("₹1,500");
    expect(rows["AprilSe's check expects"]).toMatch(/^₹0 a month/);
    expect(b.question.find((r) => r.label === "Attachments")!.value).toBe("december-slip.pdf");
    expect(b.chatQuestions).toEqual(["Why was ₹1,500 tax cut when I owe none?"]);
    expect(b.lookFirst[0]).toMatch(/^Tax of ₹1,500 was cut this month, but tax for the year works out to ₹0/);
    expect(b.lookFirst).toContain("Open the attached files first: december-slip.pdf.");
    expect(b.ref).toBe(caRef(neha, slot, "₹1,500 tax was cut in December though my salary is under ₹12.75L."));
    expect(b.ref).toMatch(/^CA-\d{4}$/);
  });

  it("a notice, a return or a job change each get their own first step", () => {
    const base = { description: "x".repeat(30), attachments: [], chatQuestions: [], lang: "en" as const };
    const first = (topic: "notice" | "filing" | "job-change") => caBrief(riya, paydaySummary(riya), { ...base, topic }).lookFirst.join(" ");
    expect(first("notice")).toContain("A notice from the tax department");
    expect(first("filing")).toContain("Form 130 (earlier 16) with AIS");
    expect(first("job-change")).toContain("both employers' Form 130");
  });

  it.each(SAMPLE_SLIPS.flatMap((s) => (["en", "hi"] as const).map((l) => [s.id, l] as const)))(
    "%s / %s: every amount in the brief comes from the engine or the tax rules",
    (id, lang) => {
      const p = getPersona(id);
      for (const topic of CA_TOPICS.map((c) => c.id)) {
        const b = caBrief(p, paydaySummary(p), { topic, description: "", attachments: [], chatQuestions: [], lang });
        expect(replyUnknownAmounts(briefText(b), { facts: buildFacts(p), userWords: "" })).toEqual([]);
        if (lang === "hi") expect(b.headings.lookFirst).toBe("CA पहले क्या देखे");
      }
    },
  );
});

describe("sentence case in the chat", () => {
  it("every suggested question starts with a capital letter", () => {
    for (const s of SAMPLE_SLIPS) for (const c of allChipsFor(getPersona(s.id))) expect(c.en).toMatch(/^[A-Z₹0-9]/);
  });

  const text = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/&#x27;/g, "'").replace(/\s+/g, " ");
  const fakeAsk = (over: Partial<Ask> = {}): Ask => ({
    messages: [],
    busy: false,
    send: () => {},
    ca: null,
    talkToCa: () => {},
    updateCa: () => {},
    finishCa: () => {},
    viewBrief: () => {},
    closeCa: () => {},
    reset: () => {},
    ...over,
  });

  it("an answer naming a place this version doesn't have still shows, with the places it knows", () => {
    const messages = [{ role: "assistant", text: "See the regime check.", source: "ai", places: ["rules", "regime"] }] as unknown as Ask["messages"];
    const t = text(renderToStaticMarkup(createElement(Chat, { persona: riya, lang: "en", inputId: "t", onOpen: () => {}, ask: fakeAsk({ messages }) })));
    expect(t).toContain("See the regime check.");
    expect(t).toContain("Old or new regime");
  });

  it("the chat: Ask AprilSe, Talk to a CA, the attach button, and sources under an AI answer", () => {
    const html = renderToStaticMarkup(
      createElement(Chat, {
        persona: riya,
        lang: "en",
        inputId: "t",
        ask: fakeAsk({
          messages: [
            { role: "user", text: "When is the ITR due?", files: ["form16.pdf"] },
            { role: "assistant", text: "By 31 July.", source: "ai", sources: [{ title: "incometax.gov.in", url: "https://www.incometax.gov.in/x" }] },
          ],
        }),
      }),
    );
    const t = text(html);
    for (const s of ["Ask AprilSe", "Talk to a CA", "form16.pdf", "Sources", "incometax.gov.in", "rules checked with Google Search"]) expect(t).toContain(s);
    expect(html).toContain('aria-label="Attach a photo or PDF"');
    expect(html).toContain('accept="image/*,application/pdf"');
    expect(html).toContain('href="https://www.incometax.gov.in/x"');
    expect(t).not.toContain("ask aprilse");
  });

  const draft = (over: Partial<CaDraft>): CaDraft => ({
    step: "need",
    topic: null,
    description: "",
    files: [],
    prefilled: false,
    slots: demoSlots(new Date(2026, 11, 11)),
    slot: null,
    chatQuestions: [],
    ...over,
  });
  const flow = (d: CaDraft) =>
    text(renderToStaticMarkup(createElement(CaFlow, { persona: riya, lang: "en", draft: d, setDraft: () => {}, onClose: () => {}, onDecide: () => {} })));

  it("the CA flow, step by step, marked as a demo", () => {
    const s1 = flow(draft({ description: "short", prefilled: false }));
    for (const s of ["Step 1 of 4", "Demo", "Tell us what you need", "Tax cut looks wrong", "Describe your question", "Add a little more: what happened, which month, what amount?", "Attach a photo or PDF", "Next: Pick a time"])
      expect(s1).toContain(s);
    const s2 = flow(draft({ step: "time" }));
    for (const s of ["Pick a time", "made up for the demo", "Next: Check and share", "10:00"]) expect(s2).toContain(s);
    const slot = demoSlots(new Date(2026, 11, 11))[1];
    const s3 = flow(draft({ step: "consent", slot, chatQuestions: ["q"] }));
    for (const s of ["Share your payslip summary and this brief with the CA?", "Yes, share and book", "Not now", "Never your PAN", "The questions you asked in chat"])
      expect(s3).toContain(s);
    const s4 = flow(draft({ step: "done", topic: "regime", description: "Should I move to the old regime this year?", slot, ref: "CA-1234" }));
    for (const s of ["Booked (demo)", "Case brief for the CA", "What the CA should look at first", "Download brief (PDF)", "Back to chat", "No real CA was booked"])
      expect(s4).toContain(s);
  });
});
