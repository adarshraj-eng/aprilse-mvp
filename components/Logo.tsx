import { LOGO } from "@/lib/logo";

// Plain SVG elements (not a component): the icon image generator only accepts plain shapes inside <svg>.
const sproutPaths = (inTile = false) => {
  const { sprout } = LOGO;
  return [
    <path key="stem" d={inTile ? sprout.stemInTile : sprout.stem} stroke={LOGO.lime} strokeWidth={5} strokeLinecap="round" />,
    <path key="right" d={sprout.leafRight} fill={LOGO.lime} />,
    <path key="left" d={sprout.leafLeft} fill={LOGO.lime} fillOpacity={0.75} />,
  ];
};

/**
 * The icon tile: a lime sprout with a small "se". Draws the tab and phone icons.
 * `square` fills the corners, for phone icons that the phone rounds itself.
 */
export function LogoMark({ size = 32, square = false }: { size?: number; square?: boolean }) {
  const { sprout, se } = LOGO;
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden="true" focusable="false">
      <rect width="64" height="64" rx={square ? 0 : 14} fill={LOGO.tile} />
      <g transform={sprout.inTile}>{sproutPaths(true)}</g>
      <path transform={se.inTile} d={se.path} fill={LOGO.white} fillRule="evenodd" />
    </svg>
  );
}

/** The sprout alone, shown before the word "aprilse" wherever the name appears as a logo. */
export function Sprout({ height = 26 }: { height?: number }) {
  const [, , w, h] = LOGO.sprout.viewBox.split(" ").map(Number);
  return (
    <svg width={Math.round((height * w) / h)} height={height} viewBox={LOGO.sprout.viewBox} aria-hidden="true" focusable="false">
      {sproutPaths()}
    </svg>
  );
}
