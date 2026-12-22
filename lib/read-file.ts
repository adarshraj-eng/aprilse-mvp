// Reads any payslip file in the browser: PDF, Word (.docx) or photo, one month or many.
// PDF and Word text is read on the device. Photos, scanned pages, and text the rules can't follow
// are read by AI through /api/read (identity numbers in text are masked first).
import { docxToItems } from "./docx";
import { PayslipError, betterRead, type PayslipRead, type TextItem } from "./payslip";
import { readPages, sortSlips } from "./payslip-many";
import { askPassword } from "./pdf-password";

export type Progress = (msg: { en: string; hi: string }) => void;
export type FilesRead = { slips: PayslipRead[]; notes: string[] };

const MAX_FILE = 25 * 1024 * 1024;
/** A whole scanned PDF is sent to the AI in one go if it's this small; bigger ones go page by page. */
const MAX_INLINE = 2_900_000;

type Kind = "pdf" | "docx" | "doc" | "image" | "unknown";

/** What a file really is, from its first bytes: phones and mail apps often drop the name or type. */
export async function kindOf(file: File): Promise<Kind> {
  const name = file.name.toLowerCase();
  const head = new Uint8Array(await file.slice(0, 1024).arrayBuffer());
  const start = String.fromCharCode(...head);
  // Some portals put a few bytes before the PDF marker.
  if (start.includes("%PDF-")) return "pdf";
  if (start.startsWith("\u00ff\u00d8\u00ff") || start.startsWith("\u0089PNG") || start.startsWith("GIF8") || start.startsWith("BM")) return "image";
  if (start.startsWith("RIFF") && start.slice(8, 12) === "WEBP") return "image";
  if (start.slice(4, 8) === "ftyp" && /hei|mif1|msf1|avif/.test(start.slice(8, 24))) return "image";
  if (start.startsWith("PK") && (start.includes("word/") || name.endsWith(".docx") || file.type.includes("wordprocessingml"))) return "docx";
  if (name.endsWith(".pdf") || file.type === "application/pdf") return "pdf";
  if (name.endsWith(".docx") || file.type.includes("officedocument.wordprocessingml")) return "docx";
  if (name.endsWith(".doc") || file.type === "application/msword") return "doc";
  if (file.type.startsWith("image/") || /\.(jpe?g|jfif|png|webp|heic|heif|gif|bmp|avif)$/.test(name)) return "image";
  return "unknown";
}

function toBase64(data: ArrayBuffer | Uint8Array): string {
  const bytes = data instanceof Uint8Array ? data : new Uint8Array(data);
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

type AiBody = { kind: "file"; mimeType: string; data: string } | { kind: "text"; text: string };

/** One request to the AI reader. A dropped connection or a busy AI gets one more try before giving up. */
async function aiRead(body: AiBody): Promise<PayslipRead[]> {
  let why = "";
  for (let attempt = 0; attempt < 2; attempt++) {
    if (attempt) await new Promise((r) => setTimeout(r, 1_500));
    try {
      const res = await fetch("/api/read", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
        ...(typeof AbortSignal !== "undefined" && "timeout" in AbortSignal ? { signal: AbortSignal.timeout(65_000) } : {}),
      });
      const j = (await res.json().catch(() => ({}))) as { slips?: PayslipRead[]; error?: string };
      if (res.ok && j.slips) return j.slips;
      why = j.error ?? (res.status === 413 ? "This file is too big to read as a scan. Upload one month at a time." : "");
      // A file the reader can't take won't work the second time either.
      if (res.status < 500) break;
    } catch {
      why = "The connection dropped while reading. Check your internet and try again.";
    }
  }
  throw new PayslipError(why || "The AI couldn't read this file just now. Try again in a minute.");
}

/** Shrinks a photo to at most 2000 px as a JPG, so it uploads fast and stays under the size limit. */
async function photoForAi(file: File): Promise<{ mimeType: string; data: string }> {
  try {
    const bmp = await createImageBitmap(file);
    // Small screenshots are enlarged a little: thin digits read better at a larger size.
    const longest = Math.max(bmp.width, bmp.height);
    const scale = longest > 2000 ? 2000 / longest : longest < 1100 ? Math.min(2, 1400 / longest) : 1;
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bmp.width * scale);
    canvas.height = Math.round(bmp.height * scale);
    const ctx = canvas.getContext("2d")!;
    // A transparent PNG would turn black as a JPG.
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(bmp, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/jpeg", 0.85));
    if (!blob) throw new Error("no blob");
    return { mimeType: "image/jpeg", data: toBase64(await blob.arrayBuffer()) };
  } catch {
    // Some formats (HEIC from iPhones) can't be drawn in every browser; the AI reads them as they are.
    const heic = /\.(heic|heif)$/i.test(file.name) || /heic|heif/.test(file.type);
    if (heic && file.size <= MAX_INLINE) return { mimeType: file.type || "image/heic", data: toBase64(await file.arrayBuffer()) };
    throw new PayslipError("This photo couldn't be opened. Take a screenshot of it, or save it as a JPG, and upload that.");
  }
}

const isLocked = (e: unknown) => /password/i.test(`${(e as { name?: string })?.name} ${e}`);

/** Opens a PDF, asking for its password when it is locked. */
async function openPdf(bytes: Uint8Array, name: string) {
  const { getDocumentProxy } = await import("unpdf");
  let password: string | undefined;
  for (let tries = 0; ; tries++) {
    try {
      return { doc: await getDocumentProxy(bytes.slice(), password ? { password } : undefined), locked: Boolean(password) };
    } catch (e) {
      if (!isLocked(e)) throw e;
      if (tries >= 5) throw new PayslipError("That password didn't open this PDF. Check it with your HR or payroll portal.");
      const given = await askPassword(name, tries > 0);
      if (!given) throw new PayslipError("This PDF is locked with a password. Upload it again and type the password (often your PAN in capitals, or your date of birth).");
      password = given;
    }
  }
}

async function readPdf(file: File, progress: Progress, notes: string[]): Promise<PayslipRead[]> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  const { extractTextItems, renderPageAsImage } = await import("unpdf");
  const asFile = () => aiRead({ kind: "file", mimeType: "application/pdf", data: toBase64(bytes) });
  let opened: Awaited<ReturnType<typeof openPdf>>;
  let pages: Awaited<ReturnType<typeof extractTextItems>>;
  try {
    opened = await openPdf(bytes, file.name);
    pages = await extractTextItems(opened.doc);
  } catch (e) {
    if (e instanceof PayslipError) throw e;
    // An older phone's browser, or a slightly damaged file: the AI can often still open it.
    if (bytes.length > MAX_INLINE) throw new PayslipError("This PDF couldn't be opened. Try downloading it again, or upload a photo or screenshot of it.");
    progress({ en: "AI is reading the PDF…", hi: "AI PDF पढ़ रहा है…" });
    const slips = await asFile();
    if (!slips.length) throw new PayslipError("This PDF couldn't be opened. Try downloading it again, or upload a photo or screenshot of it.");
    return slips;
  }
  const items: TextItem[][] = pages.items.map((page) =>
    page.map((i) => ({ str: i.str, x: i.x, y: i.y, fontSize: i.fontSize, width: i.width })),
  );
  // A scan can carry a line of real text ("Scanned with CamScanner"), so a page counts as text only with amounts on it.
  const hasText = (p: TextItem[]) =>
    p.map((i) => i.str).join("").replace(/\s/g, "").length >= 20 && (p.map((i) => i.str).join(" ").match(/\d[\d,]{2,}/g) ?? []).length >= 3;
  const asImage = new Set(items.map((p, i) => (hasText(p) ? 0 : i + 1)).filter(Boolean));
  const many = readPages(items.map((p) => (hasText(p) ? p : [])));
  let slips = [...many.slips];

  // A read that doesn't add up (often a tax line under an odd name) gets a second look; the better read is kept.
  for (const d of many.doubtful.slice(0, 6)) {
    progress({ en: `Double-checking ${d.label}…`, hi: `${d.label} दोबारा जाँच रहे हैं…` });
    try {
      const again = await aiRead({ kind: "text", text: d.text });
      slips = slips.map((s) => (s === d.slip ? betterRead(s, again[0]) : s));
    } catch {
      // The first read stands, with its warning.
    }
  }

  for (const part of many.forAi) {
    progress({ en: `AI is reading ${part.label}…`, hi: `AI ${part.label} पढ़ रहा है…` });
    try {
      const found = await aiRead({ kind: "text", text: part.text });
      slips.push(...found);
      // Scrambled text (an odd font) reads as nothing; the page's picture still shows it.
      if (!found.length && !slips.length) asImage.add(part.page);
    } catch (e) {
      notes.push(`${file.name}, ${part.label}: ${(e as Error).message}`);
    }
  }
  // Nothing found at all: look at the pages themselves.
  if (!slips.length && !asImage.size) items.slice(0, 3).forEach((_, i) => asImage.add(i + 1));

  const scanned = [...asImage].sort((a, b) => a - b).slice(0, 14);
  // A cover page or a policy page without amounts isn't worth reading when payslips were found.
  if (scanned.length && !(slips.length && scanned.every((n) => items[n - 1].length > 0))) {
    try {
      if (scanned.length === items.length && bytes.length <= MAX_INLINE && !opened.locked) {
        progress({ en: "AI is reading the scanned PDF…", hi: "AI स्कैन की गई PDF पढ़ रहा है…" });
        slips.push(...(await asFile()));
      } else {
        for (const [k, page] of scanned.entries()) {
          progress({ en: `AI is reading scanned page ${k + 1} of ${scanned.length}…`, hi: `AI स्कैन पेज ${k + 1}/${scanned.length} पढ़ रहा है…` });
          const jpg = await renderPageAsImage(opened.doc, page, { width: 1600, format: "jpeg", quality: 0.82 });
          slips.push(...(await aiRead({ kind: "file", mimeType: "image/jpeg", data: toBase64(jpg as Uint8Array) })));
        }
      }
    } catch (e) {
      notes.push(`${file.name}, scanned pages: ${(e as Error).message}`);
    }
  }
  return slips;
}

async function readDocx(file: File, progress: Progress, notes: string[]): Promise<PayslipRead[]> {
  let items: TextItem[];
  try {
    items = await docxToItems(await file.arrayBuffer());
  } catch {
    throw new PayslipError("This Word file couldn't be opened. Save it again as .docx or PDF and upload that.");
  }
  const many = readPages([items], () => "the Word file");
  let slips = [...many.slips];
  for (const d of many.doubtful.slice(0, 6)) {
    progress({ en: "Double-checking the Word file…", hi: "Word फ़ाइल दोबारा जाँच रहे हैं…" });
    try {
      const again = await aiRead({ kind: "text", text: d.text });
      slips = slips.map((s) => (s === d.slip ? betterRead(s, again[0]) : s));
    } catch {
      // The first read stands, with its warning.
    }
  }
  for (const part of many.forAi) {
    progress({ en: "AI is reading the Word file…", hi: "AI Word फ़ाइल पढ़ रहा है…" });
    try {
      slips.push(...(await aiRead({ kind: "text", text: part.text })));
    } catch (e) {
      notes.push(`${file.name}: ${(e as Error).message}`);
    }
  }
  return slips;
}

/** Reads every file, in order, and returns all the payslips found, latest month first. */
export async function readFiles(files: File[], progress: Progress): Promise<FilesRead> {
  const slips: PayslipRead[] = [];
  const notes: string[] = [];
  for (const [n, file] of files.entries()) {
    const which = files.length > 1 ? ` (${n + 1}/${files.length})` : "";
    progress({ en: `Reading ${file.name}${which}…`, hi: `${file.name} पढ़ रहे हैं${which}…` });
    if (file.size > MAX_FILE) {
      notes.push(`${file.name}: over 25 MB. Upload a smaller file.`);
      continue;
    }
    try {
      const kind = await kindOf(file);
      const found: PayslipRead[] = [];
      if (kind === "pdf") found.push(...(await readPdf(file, progress, notes)));
      else if (kind === "docx") found.push(...(await readDocx(file, progress, notes)));
      else if (kind === "image") {
        progress({ en: `AI is reading the photo${which}…`, hi: `AI फ़ोटो पढ़ रहा है${which}…` });
        found.push(...(await aiRead({ kind: "file", ...(await photoForAi(file)) })));
      }
      // Each payslip remembers its file, so the library can say where it came from.
      slips.push(...found.map((s) => ({ ...s, file: file.name.slice(0, 80) })));
      if (kind === "doc")
        notes.push(`${file.name}: old Word files (.doc) can't be read. Save it as .docx or PDF and upload that.`);
      else if (kind === "unknown") notes.push(`${file.name}: upload a PDF, a Word file (.docx) or a photo of your payslip. An Excel or web page payslip can be saved as PDF, or upload a screenshot.`);
    } catch (e) {
      notes.push(`${file.name}: ${e instanceof PayslipError ? e.message : "it couldn't be read."}`);
    }
  }
  const sorted = sortSlips(slips);
  if (!sorted.length) throw new PayslipError(notes.length ? notes.join(" ") : "No payslip was found in this file. Upload the monthly payslip, with basic pay and deductions showing.");
  return { slips: sorted, notes };
}
