// Small outline icons drawn inline, so the app needs no icon library.
const PATHS = {
  home: "M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z",
  payslip: "M14 3H6a1 1 0 0 0-1 1v16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V8zM14 3v5h5M8 13h8M8 17h5",
  save: "M4 7a2 2 0 0 1 2-2h11v4M4 7v11a2 2 0 0 0 2 2h14V9H6a2 2 0 0 1-2-2zM16 14.5h.01",
  plan: "M3 17l6-6 4 4 8-8M15 7h6v6",
  ask: "M4 5h16v11H9l-5 4z",
  upload: "M12 16V4M7 9l5-5 5 5M5 20h14",
  swap: "M4 4v6h6M20 20v-6h-6M5.6 15A7 7 0 0 0 18 17.5M18.4 9A7 7 0 0 0 6 6.5",
  next: "M9 6l6 6-6 6",
  down: "M6 9l6 6 6-6",
  fuel: "M5 20V5a1 1 0 0 1 1-1h7a1 1 0 0 1 1 1v15M4 20h11M5 10h9M14 9h2a2 2 0 0 1 2 2v5a1.5 1.5 0 0 0 3 0V8l-3-3",
  mobile: "M8 3h8a1 1 0 0 1 1 1v16a1 1 0 0 1-1 1H8a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1zM11 18h2",
  meals: "M7 3v8M5 3v5a2 2 0 0 0 4 0V3M7 11v10M17 3c-2 2-2 6 0 8v10",
  wifi: "M5 12.5a10 10 0 0 1 14 0M8 15.5a6 6 0 0 1 8 0M12 19h.01M2 9a14 14 0 0 1 20 0",
  bank: "M3 10l9-6 9 6M5 10v8M9.5 10v8M14.5 10v8M19 10v8M3 20h18",
  device: "M7 3h10a1 1 0 0 1 1 1v16a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1zM12 7v6M9.5 10.5 12 13l2.5-2.5",
  card: "M3 6h18v12H3zM3 10h18M7 15h3",
  medical: "M9 4h6v5h5v6h-5v5H9v-5H4V9h5z",
  fitness: "M6 8v8M3 10v4M18 8v8M21 10v4M6 12h12",
  gift: "M4 11h16v9H4zM3 7h18v4H3zM12 7v13M12 7C10 3 7 4 7.5 6s4.5 1 4.5 1zM12 7c2-4 5-3 4.5-1S12 7 12 7z",
  back: "M19 12H5M11 6l-6 6 6 6",
  check: "M5 12l5 5 9-10",
  send: "M4 12l16-8-6 16-2-7z",
  camera: "M4 8h3l2-3h6l2 3h3v11H4zM12 17a4 4 0 1 0 0-8 4 4 0 0 0 0 8",
  search: "M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM21 21l-5-5",
  filter: "M4 6h16M7 12h10M10 18h4",
  trash: "M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3",
  files: "M8 3h8l4 4v11H8zM16 3v4h4M4 7v14h12",
  plus: "M12 5v14M5 12h14",
  minus: "M5 12h14",
  globe: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM3.5 9h17M3.5 15h17M12 3c-2.5 3-2.5 15 0 18M12 3c2.5 3 2.5 15 0 18",
  attach: "M20 11.5l-8.5 8.5a5 5 0 0 1-7-7L13 4.5a3.5 3.5 0 0 1 5 5l-8.5 8.5a2 2 0 0 1-3-3L14 7.5",
  shield: "M12 3l8 3v6c0 4.5-3.4 8-8 9-4.6-1-8-4.5-8-9V6z",
  calendar: "M4 6h16v14H4zM4 10h16M8 3v5M16 3v5",
  briefcase: "M4 8h16v11H4zM9 8V5h6v3M4 13h16M11 13v2h2v-2",
  passport: "M6 3h12a1 1 0 0 1 1 1v16a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1zM12 7a3 3 0 1 0 0 6 3 3 0 0 0 0-6zM9 17h6",
  exit: "M14 4H6v16h8M10 12h11M17 8l4 4-4 4",
  doc: "M7 3h7l5 5v13H7zM14 3v5h5M10 13h6M10 17h6",
  spark: "M12 3v4M12 17v4M3 12h4M17 12h4M6 6l2.5 2.5M15.5 15.5 18 18M6 18l2.5-2.5M15.5 8.5 18 6",
} as const;

export type IconName = keyof typeof PATHS;

export function Icon({ name, size = 20 }: { name: IconName; size?: number }) {
  return (
    <svg
      className="icon"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.9}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      <path d={PATHS[name]} />
    </svg>
  );
}
