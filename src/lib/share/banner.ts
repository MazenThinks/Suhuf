/**
 * The share card's Surah banner (the owner's twenty-first pass): a Mushaf's illuminated header, as
 * one SVG, so a card can be drawn at any size. Original artwork, in the family of the reader's own
 * banner (globals.css, `.surah-banner`) and richer, since a card shows it large: in each end a
 * rosette of eight petals between interlaced scrolls, drawn as pale bands with a fine dark edge,
 * and a cartouche whose points reach toward them. The Surah's title in it is the King Fahd
 * Complex's calligraphy, its outlines as they are (public/surah-names, architecture §3).
 *
 * Everything is drawn in units of a hundredth of the banner's height; the ends keep their
 * proportions and the cartouche takes the width that is left.
 */

export type BannerColors = {
  /** Behind the ornament. */
  field: string;
  /** The deeper parts of the field, inside the scrolls and between the petals. */
  shade: string;
  /** The scrolls' bands and the petals. */
  band: string;
  /** The cartouche the title stands in. */
  cartouche: string;
  /** Every edge. */
  line: string;
  /** The title. */
  ink: string;
  /** The card's own ground, in the gap of the double border. */
  ground: string;
};

const n = (value: number) => String(Math.round(value * 100) / 100);

/** Eight petals about a centre, each turned an eighth. */
const petals = (path: string, turn = 0) =>
  Array.from(
    { length: 8 },
    (_, i) => `<path transform="rotate(${turn + i * 45})" d="${path}"/>`,
  ).join('');

/** A pale band with a dark edge on both sides: the same line drawn twice. */
const band = (d: string, width: number, c: BannerColors) =>
  `<path d="${d}" stroke="${c.line}" stroke-width="${n(width + 1.5)}"/>` +
  `<path d="${d}" stroke="${c.band}" stroke-width="${n(width)}"/>`;

const bead = (x: number, y: number, r: number, c: BannerColors, fill = c.band) =>
  `<circle cx="${x}" cy="${y}" r="${r}" fill="${fill}" stroke="${c.line}" stroke-width=".8"/>`;

/** The upper half of an end's scrolls; the lower half is the same, mirrored. */
function scrolls(c: BannerColors) {
  // A leaf rising beside the rosette, toward the cartouche's point.
  const leaf = 'M80 30C88 13 104 9 122 10C116 17 108 19 102 25C96 31 90 35 80 30Z';
  // The outer leaf, on the banner's edge.
  const outer = 'M44 30C36 13 24 10 9 11C14 17 20 19 25 25C30 31 35 35 44 30Z';
  return (
    `<path d="${leaf}" fill="${c.shade}" stroke="${c.line}" stroke-width=".9"/>` +
    `<path d="${outer}" fill="${c.shade}" stroke="${c.line}" stroke-width=".9"/>` +
    // Two bands that cross: one from the rosette's side out along the edge and back in a curl, one
    // from the middle line up through it.
    band('M81 34C90 40 100 34 104 25C108 16 118 12 127 15C133 17 133 25 127 26', 2.6, c) +
    band('M97 48C101 40 98 30 90 24C82 17 74 11.5 62 11', 2.4, c) +
    band('M43 34C34 40 25 34 22 25C19 17 12 15 8 20', 2.6, c) +
    band('M10 47C16 42 27 44 32 36C37 26 48 11.5 62 11', 2.4, c) +
    bead(127, 25.5, 2.1, c) +
    bead(8.5, 21.5, 2.1, c) +
    bead(62, 11, 2.3, c)
  );
}

function end(c: BannerColors) {
  const half = scrolls(c);
  return (
    // The deeper ground around the rosette, a lozenge between the scrolls.
    `<path d="M2 50C22 44 34 30 62 20C90 30 100 44 118 50C100 56 90 70 62 80C34 70 22 56 2 50Z" fill="${c.shade}"/>` +
    `<g fill="none" stroke-linecap="round" stroke-linejoin="round">${half}<g transform="matrix(1 0 0 -1 0 100)">${half}</g></g>` +
    // The rosette: sixteen petals in two rows, a ring and a bead at its heart.
    `<g transform="translate(62 50)" stroke="${c.line}" stroke-width=".9">` +
    `<circle r="25.5" fill="${c.field}"/>` +
    `<g fill="${c.shade}">${petals('M0 -8C7 -13 8 -20 0 -25C-8 -20 -7 -13 0 -8Z', 22.5)}</g>` +
    `<g fill="${c.band}">${petals('M0 -4C7.5 -9 9 -18.5 0 -24.5C-9 -18.5 -7.5 -9 0 -4Z')}</g>` +
    `<g stroke-width=".6" fill="none">${petals('M0 -8V-17')}</g>` +
    `<circle r="5" fill="${c.cartouche}"/><circle r="2.2" fill="${c.line}" stroke="none"/></g>`
  );
}

/** How wide the interlace beside the rosette is, where the banner has the room for it. */
const KNOT = 78;

/** An interlace of two crossing bands with curled ends, for a long banner's outer side. */
function knot(c: BannerColors) {
  const half =
    `<path d="M39 9C31 11 28 17 30 23C34 21 44 21 48 23C50 17 47 11 39 9Z" fill="${c.shade}" stroke="${c.line}" stroke-width=".9"/>` +
    `<path d="M4 30C10 28 14 32 15 39C10 41 5 38 4 30Z" fill="${c.shade}" stroke="${c.line}" stroke-width=".9"/>` +
    `<path d="M74 30C68 28 64 32 63 39C68 41 73 38 74 30Z" fill="${c.shade}" stroke="${c.line}" stroke-width=".9"/>` +
    band('M39 50C30 46 27 33 23 24C19 15 10 12 5 17C3 20 5 24 9 23', 2.6, c) +
    band('M39 50C48 46 51 33 55 24C59 15 68 12 73 17C75 20 73 24 69 23', 2.6, c) +
    band('M1 50C15 49 20 26 39 25C58 26 63 49 77 50', 2.6, c) +
    bead(9, 22.5, 2, c) +
    bead(69, 22.5, 2, c);
  return (
    `<path d="M14 50C24 46 28 32 39 30C50 32 54 46 64 50C54 54 50 68 39 70C28 68 24 54 14 50Z" fill="${c.shade}"/>` +
    `<g fill="none" stroke-linecap="round" stroke-linejoin="round">${half}<g transform="matrix(1 0 0 -1 0 100)">${half}</g></g>` +
    `<g transform="translate(39 50)" stroke="${c.line}" stroke-width=".8" fill="${c.band}">` +
    [0, 90, 180, 270]
      .map(
        (turn) => `<path transform="rotate(${turn})" d="M0 0C5 -3 5 -9 0 -12C-5 -9 -5 -3 0 0Z"/>`,
      )
      .join('') +
    `<circle r="2.2" fill="${c.line}" stroke="none"/></g>`
  );
}

/** Half the cartouche's outline, from its middle to its point and back, `inset` units inside. */
const point = (inset: number) => {
  const y = 9 + inset;
  const x = inset * 1.9;
  return (
    `M200 ${n(y)}H${n(176 + x)}C${n(166 + x)} ${n(y)} ${n(163 + x)} ${n(y + 5)} ${n(160 + x)} ${n(y + 11)}` +
    `C${n(156 + x)} ${n(y + 8)} ${n(150 + x)} ${n(y + 11)} ${n(149 + x)} ${n(y + 18 - inset * 0.5)}` +
    `C${n(145 + x)} ${n(36 + inset * 0.5)} ${n(138 + x)} ${n(46 + inset * 0.4)} ${n(127 + x)} 50` +
    `C${n(138 + x)} ${n(54 - inset * 0.4)} ${n(145 + x)} ${n(64 - inset * 0.5)} ${n(149 + x)} ${n(100 - (y + 18 - inset * 0.5))}` +
    `C${n(150 + x)} ${n(100 - (y + 11))} ${n(156 + x)} ${n(100 - (y + 8))} ${n(160 + x)} ${n(100 - (y + 11))}` +
    `C${n(163 + x)} ${n(100 - (y + 5))} ${n(166 + x)} ${n(100 - y)} ${n(176 + x)} ${n(100 - y)}H200`
  );
};

/** The title's height in the cartouche, of the banner's hundred. */
const LETTERS = 76;
/** Where the title stands in a banner, in its pixels: a video brings it there (scene.ts). */
export function titleIn(width: number, height: number, titleWidth: number, titleHeight: number) {
  const tall = (LETTERS / 100) * height;
  const wide = (tall * titleWidth) / titleHeight;
  return { x: (width - wide) / 2, y: (height - tall) / 2, width: wide, height: tall };
}

/** A calligraphy file's own outlines, without the <svg> around them. */
const outlinesOf = (title: string) => /<svg[^>]*>([\s\S]*)<\/svg>/.exec(title)?.[1] ?? '';

/** A Surah's title by itself, in one colour, `width` by `height` pixels: its outlines as they are. */
export const titleSvg = (
  title: string,
  titleWidth: number,
  titleHeight: number,
  color: string,
  width: number,
  height: number,
) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${titleWidth} ${titleHeight}"><g fill="${color}">${outlinesOf(title)}</g></svg>`;

/**
 * The banner, `width` by `height` pixels. `title` is a Surah's calligraphy file (its own <svg>,
 * `titleWidth` by `titleHeight` in its units), or nothing: the cartouche is then left for it.
 */
export function bannerSvg({
  width,
  height,
  title,
  titleWidth,
  titleHeight,
  colors: c,
}: {
  width: number;
  height: number;
  title: string;
  titleWidth: number;
  titleHeight: number;
  colors: BannerColors;
}): string {
  const w = (width / height) * 100;
  // The ends keep their size; on a narrow banner they are cut at their outer side, so the title
  // always has its room.
  const letters = LETTERS;
  const lettersWidth = (letters * titleWidth) / titleHeight;
  const room = Math.max(130, (w - lettersWidth - 8) / 2);
  const cut = Math.max(0, 200 - Math.max(room, 150));
  // A long banner has the interlace on the outer side of each rosette too.
  const long = w - 2 * (200 + KNOT) >= lettersWidth + 40;
  const shift = long ? KNOT : 0;
  const side = (transform: string) =>
    `<g transform="${transform}">${long ? `<g transform="translate(6 0)">${knot(c)}</g>` : ''}` +
    `<g transform="translate(${n(6 - cut + shift)} 0)">` +
    `${end(c)}` +
    `<path d="M127 50H121" stroke="${c.line}" stroke-width="1.4"/>${bead(121.5, 50, 3.2, c, c.shade)}` +
    `</g></g>`;
  const middle = (inset: number, fill: string, stroke: number) => {
    const from = 206 - cut + shift;
    return (
      `<rect x="${n(from - 0.5)}" y="${n(9 + inset)}" width="${n(Math.max(0, w - 2 * from) + 1)}" height="${n(82 - 2 * inset)}" fill="${fill}"/>` +
      [`translate(${n(from - 200)} 0)`, `translate(${n(w - from + 200)} 0) scale(-1 1)`]
        .map(
          (at) =>
            `<path transform="${at}" d="${point(inset)}" fill="${fill}" stroke="${c.line}" stroke-width="${stroke}" stroke-linejoin="round"/>`,
        )
        .join('') +
      `<path d="M${n(from - 0.5)} ${n(9 + inset)}H${n(w - from + 0.5)}M${n(from - 0.5)} ${n(91 - inset)}H${n(w - from + 0.5)}" stroke="${c.line}" stroke-width="${stroke}"/>`
    );
  };
  const glyphs = outlinesOf(title);
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${n(w)} 100">` +
    `<defs><clipPath id="inside"><rect x="5" y="5" width="${n(w - 10)}" height="90" rx="3.5"/></clipPath></defs>` +
    `<rect x=".7" y=".7" width="${n(w - 1.4)}" height="98.6" rx="7" fill="${c.ground}" stroke="${c.line}" stroke-width="1.4"/>` +
    `<rect x="4.4" y="4.4" width="${n(w - 8.8)}" height="91.2" rx="4.2" fill="${c.field}" stroke="${c.line}" stroke-width="1"/>` +
    `<g clip-path="url(#inside)">` +
    side('') +
    side(`translate(${n(w)} 0) scale(-1 1)`) +
    middle(0, c.band, 1.1) +
    middle(3.6, c.cartouche, 0.9) +
    `</g>` +
    `<svg x="${n((w - lettersWidth) / 2)}" y="${n((100 - letters) / 2)}" width="${n(lettersWidth)}" height="${letters}" viewBox="0 0 ${titleWidth} ${titleHeight}"><g fill="${c.ink}">${glyphs}</g></svg>` +
    `</svg>`
  );
}
