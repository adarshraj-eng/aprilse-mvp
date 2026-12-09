import { ImageResponse } from "next/og";
import { LogoMark } from "@/components/Logo";

// PNG versions of the logo: 32 for older browser tabs, 180 for iPhone home screens, 192 and 512 for Android.
const SIZES = [32, 180, 192, 512];

export const dynamicParams = false;
export function generateStaticParams() {
  return SIZES.map((s) => ({ size: String(s) }));
}

export async function GET(_req: Request, { params }: { params: Promise<{ size: string }> }) {
  const size = Number((await params).size);
  if (!SIZES.includes(size)) return new Response("Not found", { status: 404 });
  // Phones round home-screen icons themselves, so those fill the square; the tab icon keeps its corners.
  return new ImageResponse(<LogoMark size={size} square={size >= 180} />, { width: size, height: size });
}
