import { readFileSync } from 'node:fs';
import { brotliDecompressSync } from 'node:zlib';

/**
 * The characters a font file maps to a glyph (its cmap, Windows Unicode subtable), read from a
 * WOFF2 or TrueType file with Node alone: enough to check the bundled faces cover the text they
 * draw. WOFF2: header, table directory, then one Brotli stream holding every table in directory
 * order (cmap is never transformed).
 */
export function fontCharacters(path: string | URL): Set<number> {
  const file = readFileSync(path);
  const cmap =
    file.toString('latin1', 0, 4) === 'wOF2' ? woff2Table(file, 'cmap') : sfntTable(file, 'cmap');
  return cmapCharacters(cmap);
}

// WOFF2's known tags, by index (WOFF2 §5.1; "_" stands for a space); 63 means the tag follows.
const KNOWN_TAGS = (
  'cmap head hhea hmtx maxp name OS/2 post cvt_ fpgm glyf loca prep CFF_ VORG EBDT EBLC gasp hdmx kern LTSH ' +
  'PCLT VDMX vhea vmtx BASE GDEF GPOS GSUB EBSC JSTF MATH CBDT CBLC COLR CPAL SVG_ sbix acnt avar bdat bloc ' +
  'bsln cvar fdsc feat fmtx fvar gvar hsty just lcar mort morx opbd prop trak Zapf Silf Glat Gloc Feat Sill'
)
  .split(' ')
  .map((tag) => tag.replace('_', ' '));

function woff2Table(file: Buffer, wanted: string): Buffer {
  const numTables = file.readUInt16BE(12);
  const compressedSize = file.readUInt32BE(20);
  let at = 48;
  const base128 = () => {
    let value = 0;
    for (let i = 0; i < 5; i += 1) {
      const byte = file[at++]!;
      value = value * 128 + (byte & 0x7f);
      if ((byte & 0x80) === 0) return value;
    }
    throw new Error('Bad UIntBase128');
  };
  const tables: { tag: string; length: number }[] = [];
  for (let i = 0; i < numTables; i += 1) {
    const flags = file[at++]!;
    let tag = KNOWN_TAGS[flags & 0x3f];
    if ((flags & 0x3f) === 63) {
      tag = file.toString('latin1', at, at + 4);
      at += 4;
    }
    const version = flags >> 6;
    const length = base128();
    // glyf and loca are transformed unless version 3; every other table only when not version 0.
    const transformed = tag === 'glyf' || tag === 'loca' ? version !== 3 : version !== 0;
    tables.push({ tag: tag!, length: transformed ? base128() : length });
  }
  const data = brotliDecompressSync(file.subarray(at, at + compressedSize));
  let offset = 0;
  for (const table of tables) {
    if (table.tag === wanted) return data.subarray(offset, offset + table.length);
    offset += table.length;
  }
  throw new Error(`No ${wanted} table`);
}

function sfntTable(file: Buffer, wanted: string): Buffer {
  const numTables = file.readUInt16BE(4);
  for (let i = 0; i < numTables; i += 1) {
    const record = 12 + i * 16;
    if (file.toString('latin1', record, record + 4) === wanted) {
      const offset = file.readUInt32BE(record + 8);
      return file.subarray(offset, offset + file.readUInt32BE(record + 12));
    }
  }
  throw new Error(`No ${wanted} table`);
}

/** Every code point with a glyph other than .notdef, from a format 12 or format 4 subtable. */
function cmapCharacters(cmap: Buffer): Set<number> {
  const records = Array.from({ length: cmap.readUInt16BE(2) }, (_, i) => ({
    platform: cmap.readUInt16BE(4 + i * 8),
    encoding: cmap.readUInt16BE(6 + i * 8),
    offset: cmap.readUInt32BE(8 + i * 8),
  }));
  const chars = new Set<number>();
  const full = records.find((r) => r.platform === 3 && r.encoding === 10);
  if (full && cmap.readUInt16BE(full.offset) === 12) {
    const at = full.offset;
    const groups = cmap.readUInt32BE(at + 12);
    for (let g = 0; g < groups; g += 1) {
      const start = cmap.readUInt32BE(at + 16 + g * 12);
      const end = cmap.readUInt32BE(at + 20 + g * 12);
      const glyph = cmap.readUInt32BE(at + 24 + g * 12);
      for (let c = start; c <= end; c += 1) if (glyph + c - start !== 0) chars.add(c);
    }
    return chars;
  }
  const bmp = records.find((r) => r.platform === 3 && r.encoding === 1);
  if (!bmp || cmap.readUInt16BE(bmp.offset) !== 4) throw new Error('No Unicode cmap subtable');
  const at = bmp.offset;
  const segments = cmap.readUInt16BE(at + 6) / 2;
  const ends = at + 14;
  const starts = ends + segments * 2 + 2;
  const deltas = starts + segments * 2;
  const rangeOffsets = deltas + segments * 2;
  for (let s = 0; s < segments; s += 1) {
    const start = cmap.readUInt16BE(starts + s * 2);
    const end = cmap.readUInt16BE(ends + s * 2);
    const delta = cmap.readInt16BE(deltas + s * 2);
    const rangeOffset = cmap.readUInt16BE(rangeOffsets + s * 2);
    for (let c = start; c <= end && c !== 0xffff; c += 1) {
      let glyph: number;
      if (rangeOffset === 0) glyph = (c + delta) & 0xffff;
      else {
        const index = cmap.readUInt16BE(rangeOffsets + s * 2 + rangeOffset + (c - start) * 2);
        glyph = index === 0 ? 0 : (index + delta) & 0xffff;
      }
      if (glyph !== 0) chars.add(c);
    }
  }
  return chars;
}
