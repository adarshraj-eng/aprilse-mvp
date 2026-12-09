import { readFileSync } from "node:fs";
import path from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { GET as icon } from "@/app/icons/[size]/route";
import manifest from "@/app/manifest";
import { LogoMark, Sprout } from "@/components/Logo";
import { LOGO, logoSvg } from "@/lib/logo";

describe("AprilSe logo", () => {
  it("the tab icon file is drawn from the same shapes as the header logo", () => {
    const file = readFileSync(path.join(__dirname, "..", "public", "aprilse-icon.svg"), "utf8");
    expect(file).toBe(`${logoSvg()}\n`);
    const header = renderToStaticMarkup(<LogoMark size={32} />);
    for (const d of [LOGO.sprout.stemInTile, LOGO.sprout.leafRight, LOGO.sprout.leafLeft, LOGO.se.path]) {
      expect(file).toContain(d);
      expect(header).toContain(d);
    }
  });

  it("uses no font, so it looks the same on every device", () => {
    expect(logoSvg()).not.toContain("<text");
    expect(renderToStaticMarkup(<LogoMark />)).not.toContain("<text");
  });

  it("the header shows the sprout alone, without the se, before the word", () => {
    const sprout = renderToStaticMarkup(<Sprout />);
    expect(sprout).toContain(LOGO.sprout.leafRight);
    expect(sprout).not.toContain(LOGO.se.path);
    expect(sprout).toContain(LOGO.sprout.stem);
  });

  it("in the icon, the stem's rounded end lines up with the bottom of the se", () => {
    const [tx, ty, k] = [-5.5, -4, 0.9]; // sprout.inTile
    const stemBottom = ty + k * (61.9 + 2.5); // stem end plus its round cap (stroke 5)
    const seBottom = 44 + 0.1 * 100; // se.inTile: 100 units tall at 0.1
    expect(Math.abs(stemBottom - seBottom)).toBeLessThan(0.1);
    expect(LOGO.sprout.inTile).toBe(`translate(${tx} ${ty}) scale(${k})`);
    expect(LOGO.se.inTile).toBe("translate(35.4 44) scale(0.1)");
  });

  it("the se is the traced app font: one outline for the s, and the e with its hole", () => {
    expect(LOGO.se.path.match(/M/g)).toHaveLength(3);
    expect(logoSvg()).toContain('fill-rule="evenodd"');
  });

  it("phone icons fill the square; the tab icon keeps rounded corners", () => {
    expect(renderToStaticMarkup(<LogoMark square />)).toContain('rx="0"');
    expect(renderToStaticMarkup(<LogoMark />)).toContain('rx="14"');
  });

  it.each([32, 180, 192, 512])("makes the %ipx PNG icon", async (size) => {
    const res = await icon(new Request(`http://x/icons/${size}`), { params: Promise.resolve({ size: String(size) }) });
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("image/png");
    const png = new Uint8Array(await res.arrayBuffer());
    // PNG width and height are stored at bytes 16-23.
    const view = new DataView(png.buffer);
    expect([view.getUint32(16), view.getUint32(20)]).toEqual([size, size]);
  });

  it("refuses sizes it doesn't make", async () => {
    const res = await icon(new Request("http://x/icons/99"), { params: Promise.resolve({ size: "99" }) });
    expect(res.status).toBe(404);
  });

  it("the home-screen manifest names AprilSe and lists the phone icons", () => {
    const m = manifest();
    expect(m.short_name).toBe("AprilSe");
    expect(m.icons?.map((i) => i.sizes)).toEqual(["192x192", "512x512", "any"]);
  });
});
