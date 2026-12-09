import type { Metadata, Viewport } from "next";
import { Google_Sans, Google_Sans_Flex } from "next/font/google";
import { Splash } from "@/components/Splash";
import "./globals.css";

// Google Sans is the typeface SalarySe uses; it also covers Hindi (Devanagari).
const sans = Google_Sans({ variable: "--font-sans", subsets: ["latin", "devanagari"], adjustFontFallback: false });
// The Flex version goes up to weight 900 for big numbers and headings.
const display = Google_Sans_Flex({ variable: "--font-display", subsets: ["latin"], adjustFontFallback: false });

export const metadata: Metadata = {
  title: "AprilSe · pay and tax coach (demo)",
  description: "A Mesa BSL concept for SalarySe: payslip explained, tax worked out by a rules engine, one suggested step.",
  // The sprout-and-"se" logo: SVG for modern browsers, PNG for older tabs and iPhone home screens.
  icons: {
    icon: [
      { url: "/aprilse-icon.svg", type: "image/svg+xml" },
      { url: "/icons/32", sizes: "32x32", type: "image/png" },
    ],
    apple: [{ url: "/icons/180", sizes: "180x180", type: "image/png" }],
  },
};

// interactiveWidget: on Android the page shrinks above the keyboard instead of scrolling under it.
export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#070708",
  viewportFit: "cover",
  colorScheme: "dark",
  interactiveWidget: "resizes-content",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${sans.variable} ${display.variable}`}>
      <body>
        <Splash />
        {children}
      </body>
    </html>
  );
}
