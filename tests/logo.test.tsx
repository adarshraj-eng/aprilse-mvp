import { readFileSync } from "node:fs";
import path from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { GET as icon } from "@/app/icons/[size]/route";
import manifest from "@/app/manifest";
import { LogoMark, Sprout } from "@/components/Logo";
import { Splash } from "@/components/Splash";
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

  it("in the icon, the se sits just right of the stem, between the leaves and the stem's end", () => {
    const [tx, ty, k] = [-3.5, -4, 0.9]; // sprout.inTile
    const [sx, sy, sk] = [30.6, 35, 0.11]; // se.inTile; the se is 196.5 × 100 units
    expect(LOGO.sprout.inTile).toBe(`translate(${tx} ${ty}) scale(${k})`);
    expect(LOGO.se.inTile).toBe(`translate(${sx} ${sy}) scale(${sk})`);
    const stemRight = tx + k * (32 + 2.5);
    const lowestLeaf = ty + k * 38; // where the left leaf meets the stem
    const stemEnd = ty + k * (61.9 + 2.5);
    expect(sx - stemRight).toBeGreaterThan(2); // a small gap, right beside the stem
    expect(sx - stemRight).toBeLessThan(5);
    expect(sy).toBeGreaterThan(lowestLeaf); // below the leaves
    expect(sy + sk * 100).toBeLessThan(stemEnd - 6); // well above the stem's end
    expect(sx + sk * 196.5).toBeLessThan(58); // inside the tile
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

  it("the opening screen is the sprout and the word aprilse, hidden from screen readers", () => {
    const html = renderToStaticMarkup(<Splash />);
    expect(html).toContain('class="splash" aria-hidden="true"');
    for (const d of [LOGO.sprout.stem, LOGO.sprout.leafRight, LOGO.sprout.leafLeft]) expect(html).toContain(d);
    expect(html.replace(/<[^>]+>/g, "")).toBe("aprilse");
    // The same sprout box as the header logo, so it can land exactly on it.
    expect(html).toContain(`viewBox="${LOGO.sprout.viewBox}"`);
  });
});
