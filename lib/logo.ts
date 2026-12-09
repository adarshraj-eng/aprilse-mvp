// The AprilSe logo. Tab and phone icons (option S5): a big lime sprout with a small white "se" on a dark tile.
// In the header, the sprout alone sits before the word "aprilse".
// Drawn only with shapes, so it looks the same everywhere. The "se" outline is traced from the app's own font
// (Google Sans Flex, weight 900, letter spacing -0.02em, as in the wordmark), 100 units tall.

export const LOGO = {
  tile: "#16161b",
  lime: "#eef14a",
  white: "#ffffff",
  /** Stem and two leaves, in a 64 × 64 box. */
  sprout: {
    stem: "M32 52V30",
    /** In the icon the stem runs longer, so its rounded end lines up with the bottom of the "se". */
    stemInTile: "M32 61.9V30",
    leafRight: "M32 33c0-10 7-17 18-17 0 11-7 17-18 17z",
    leafLeft: "M32 38c0-8-6-13-15-13 0 8 6 13 15 13z",
    /** Where the sprout sits in the icon tile. */
    inTile: "translate(-5.5 -4) scale(0.9)",
    /** The box around the sprout alone, for the header. */
    viewBox: "16 14.5 35 41",
  },
  /** Lowercase "se" in Google Sans Flex 900, as one filled outline (the hole in the "e" uses even-odd). */
  se: {
    inTile: "translate(35.4 44) scale(0.1)",
    path: "M43 0.1L47 0L49.1 0L54.5 0.3L57.8 0.7L59.9 1L64.7 1.9L70.2 3.3L75.3 5.2L80.7 7.8L85.8 10.9L90.5 14.3L90.6 14.6L90.1 15.2L73.2 33.5L72.9 33.4L68.9 30.9L65 28.9L61.4 27.5L56.3 26L52.1 25.3L46.7 25L44.6 25.2L42.2 25.6L40.3 26.3L39 27.3L38.2 28.5L37.9 30L38.1 30.9L38.6 31.8L39.8 32.7L41.3 33.4L44 34.3L48.2 35.4L63.8 39.2L68.4 40.7L73.2 42.6L77.4 44.6L81 46.8L83.9 48.9L86.4 51.4L88.5 54.1L90.1 56.8L90.4 57.4L91.4 60.1L91.9 62.5L92.3 64L92.4 67.6L92.2 71.8L91.6 74.9L90.4 78.8L88.9 81.8L88.6 82.4L86.1 85.7L83.4 88.5L80.4 91.1L76.6 93.5L72.9 95.4L68.4 97.2L63.8 98.4L58.7 99.3L55.4 99.7L51.8 99.9L45.5 100L38.5 99.6L35.5 99.4L31.6 98.7L26.2 97.5L20.8 95.7L16.6 93.9L12.6 91.8L8.7 89.3L4.2 86L0 82.4L0.1 82.1L18.4 63.3L18.7 63.2L22 65.9L25.3 68.1L28.9 70.1L33.1 71.9L36.1 72.8L40 73.8L47.3 74.4L51.5 74.3L54.5 73.8L56.3 73.1L57.5 72.4L58.5 71.2L59 70.3L59.2 69.4L58.9 67.6L58.3 66.7L57.5 65.9L56.3 65.2L54.8 64.5L51.8 63.6L46.4 62.1L33.4 58.9L27.7 57.1L23.2 55.3L19.6 53.5L16.2 51.4L13.2 49.1L10.4 46.2L8.5 43.5L7.1 40.8L5.9 37.5L5.3 34.5L5.1 30.9L5 30.6L5.3 26.4L6 22.7L7.1 19.4L8.8 16.1L11.1 13.1L13.4 10.7L16.9 8L20.8 5.6L25.6 3.4L30.7 1.9L34.9 1L39.7 0.4ZM146.4 0.1L148.5 0.1L153.9 0.3L159.6 1.3L164.5 2.5L169.2 4.4L173.8 6.7L178.3 9.8L182.5 13.4L185.9 17L188.7 20.6L191 24.5L193.2 29.4L194.4 33L195.3 36.6L195.6 38.1L196.2 42.6L196.5 48.6L196.5 51.1L196.2 54.4L195.6 58L195.5 58.2L195.2 58.2L132.8 58.2L132.5 58.3L132.8 59.5L133.8 62.5L135.2 65.1L137 67.6L138.8 69.6L141.3 71.4L143.4 72.5L146.7 73.7L149.1 74.1L153 74.4L156.6 74.1L159 73.7L162 72.8L164.8 71.6L168.4 69.6L171.8 67L175 64L175.3 64L190.1 78L193.4 81.2L193.4 81.5L189.5 85.2L185.8 88.2L181.6 91.1L177.4 93.6L173.5 95.4L169.6 96.9L164.1 98.4L159 99.3L153.3 99.9L147.9 100L145.5 99.9L141 99.7L137.6 99.3L135.8 99.1L131.6 98.1L126.8 96.6L125.3 96L122 94.5L118.7 92.7L117.8 92.1L114 89.3L109.8 85.4L107.2 82.4L104.5 78.6L102.1 74.5L100.2 70.3L98.7 65.8L97.5 60.4L96.9 55.6L96.7 50.5L96.9 45L97.8 39L98.7 35.1L100 31.2L102.2 26.1L104.5 22.1L107.5 17.9L110.8 14.3L114.1 11.2L118.7 8L122.6 5.7L127.1 3.7L133.1 1.9L137.3 0.9L142.2 0.3ZM146.4 27.2L144.9 27.4L142.5 28.1L140.4 29L137.9 30.7L136 32.7L134.2 35.1L133 37.8L132.1 40.8L132.5 41L149.1 41L163.2 41L163.5 40.8L163.4 39.9L163 38.1L161.8 35.1L160.3 32.7L158.1 30.4L156 29L154.2 28.1L153.3 27.8L151.8 27.4L149.7 27.2L148.2 27.1Z",
  },
} as const;

/** The icon tile as a standalone SVG file (the browser tab icon). */
export function logoSvg(): string {
  const { sprout, se } = LOGO;
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">`,
    `<rect width="64" height="64" rx="14" fill="${LOGO.tile}"/>`,
    `<g transform="${sprout.inTile}">`,
    `<path d="${sprout.stemInTile}" stroke="${LOGO.lime}" stroke-width="5" stroke-linecap="round"/>`,
    `<path d="${sprout.leafRight}" fill="${LOGO.lime}"/>`,
    `<path d="${sprout.leafLeft}" fill="${LOGO.lime}" fill-opacity="0.75"/>`,
    `</g>`,
    `<path transform="${se.inTile}" d="${se.path}" fill="${LOGO.white}" fill-rule="evenodd"/>`,
    `</svg>`,
  ].join("");
}
