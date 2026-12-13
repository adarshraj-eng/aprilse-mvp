// Ask AprilSe answers general questions, not only ones about the payslip. Gemini is mocked.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { generateContent } = vi.hoisted(() => ({ generateContent: vi.fn() }));
vi.mock("@google/genai", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@google/genai")>();
  return { ...actual, GoogleGenAI: class { models = { generateContent }; } };
});

import { POST as chat } from "@/app/api/chat/route";
import { systemPrompt } from "@/lib/ai";
import { fallbackAnswer } from "@/lib/answers";
import { amountsIn, buildFacts } from "@/lib/facts";
import { GENERAL_TOPICS, generalAnswer } from "@/lib/general";
import { samplePersona } from "@/lib/sample-persona";

const reply = (text: string) => ({ text, candidates: [{ finishReason: "STOP", content: { role: "model", parts: [{ text }] } }] });
let ip = 100;
const riya = samplePersona("riya");
const ask = (text: string) =>
  chat(
    new Request("http://test/api/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-forwarded-for": `10.1.0.${++ip}` },
      body: JSON.stringify({ payslip: riya.slip, lang: "en", messages: [{ role: "user", text }] }),
    }),
  ).then((r) => r.json() as Promise<{ reply: string; source: string; reason?: string }>);
const systemOf = (i: number) => JSON.stringify((generateContent.mock.calls[i][0] as { config: Record<string, unknown> }).config.systemInstruction);

beforeEach(() => {
  generateContent.mockReset();
  process.env.GEMINI_API_KEY = "test-key";
  vi.spyOn(console, "warn").mockImplementation(() => {});
});
afterEach(() => {
  delete process.env.GEMINI_API_KEY;
  vi.restoreAllMocks();
});

describe("the AI is told to answer general questions", () => {
  const prompt = systemPrompt(buildFacts(riya), "en");
  it("answers general and everyday questions directly, without saying it's outside its role", () => {
    expect(prompt).toContain("Answer general questions too, directly and helpfully");
    expect(prompt).toContain("Never say a question is outside your role");
    expect(prompt).not.toMatch(/steer back/i);
  });
  it("keeps the guardrails: no invented amounts, no promised returns, no harmful requests", () => {
    expect(prompt).toContain("Don't invent rupee amounts");
    expect(prompt).toContain("Don't promise returns");
    expect(prompt).toContain("SEBI-registered adviser");
    expect(prompt).toContain("Decline briefly anything harmful, illegal or meant to evade tax");
    expect(prompt).toContain("You may still explain loans, EMIs and credit scores when asked");
  });
});

describe("the live chat passes general answers through", () => {
  it("a general answer comes back as the AI's answer", async () => {
    generateContent.mockResolvedValue(reply("Paris is the capital of France."));
    const r = await ask("What is the capital of France?");
    expect(r).toMatchObject({ source: "ai", reply: "Paris is the capital of France." });
  });

  it("an answer with a made-up amount gets one more try without it, and the clean answer is shown", async () => {
    generateContent
      .mockResolvedValueOnce(reply("Keep an emergency fund of about ₹3,33,333."))
      .mockResolvedValueOnce(reply("Keep three to six months of your essential expenses aside."));
    const r = await ask("How much emergency fund should I keep?");
    expect(r).toMatchObject({ source: "ai", reply: "Keep three to six months of your essential expenses aside." });
    expect(systemOf(1)).toContain("Answer again without them");
    expect(systemOf(1)).toContain("₹3,33,333");
  });

  it("if the second try also has an unchecked amount, the pre-written answer is shown", async () => {
    generateContent.mockResolvedValue(reply("Save ₹4,44,444 a year."));
    const r = await ask("How much emergency fund should I keep?");
    expect(r.source).toBe("fallback");
    expect(r.reason).toBe("number-check");
    expect(r.reply).toContain("three to six months of your essential expenses");
  });
});

describe("pre-written general answers, when the AI is unavailable", () => {
  it.each([
    ["What is ITR and who needs to file it?", "income tax return (ITR)"],
    ["Do I have to file ITR?", "income tax return (ITR)"],
    ["what is form 16", "Form 16"],
    ["what is GST?", "Goods and Services Tax"],
    ["Explain SIP vs lump sum", "systematic investment plan"],
    ["What is a mutual fund?", "pools money from many people"],
    ["How much emergency fund should I keep?", "three to six months"],
    ["How do I make a monthly budget?", "50/30/20"],
    ["What is a credit score and how do I improve it?", "300 to 900"],
    ["What is inflation?", "rise in prices over time"],
    ["Should I buy term insurance?", "Term insurance pays your family"],
    ["PPF or ELSS?", "Public Provident Fund"],
  ])("%s", (q, expected) => {
    expect(fallbackAnswer(riya, q, "en")).toContain(expected);
  });

  it("works in Hindi", () => {
    expect(fallbackAnswer(riya, "क्रेडिट स्कोर कैसे बढ़ाएँ?", "hi")).toContain("CIBIL");
    expect(fallbackAnswer(riya, "म्यूचुअल फंड क्या है?", "hi")).toContain("म्यूचुअल फंड");
  });

  it("no general answer quotes a rupee amount that could go out of date", () => {
    const qs = ["itr", "form 16", "gst", "sip", "mutual fund", "emergency fund", "monthly budget", "credit score", "inflation", "term insurance", "ppf"];
    expect(qs.length).toBe(GENERAL_TOPICS);
    for (const q of qs) for (const lang of ["en", "hi"] as const) expect(amountsIn(generalAnswer(q)![lang])).toEqual([]);
  });

  it("payslip questions still get payslip answers", () => {
    expect(fallbackAnswer(riya, "Explain my payslip", "en")).not.toContain("income tax return (ITR)");
    expect(fallbackAnswer(riya, "What is HRA?", "en")).toContain("House Rent Allowance");
    expect(fallbackAnswer(riya, "What happens to my tax after the raise?", "en")).toContain("April 2027");
  });

  it("anything else gets an honest 'ask again', not 'I can only do your payslip'", () => {
    const a = fallbackAnswer(riya, "What is the capital of France?", "en");
    expect(a).toContain("I couldn't answer that one just now. Please ask again in a moment.");
    expect(a).not.toContain("from your payslip");
  });
});
