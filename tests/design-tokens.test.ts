import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { contrastRatio } from './lib/contrast';

const css = readFileSync(new URL('../src/app/globals.css', import.meta.url), 'utf8');

function tokens(selector: string): Record<string, string> {
  const start = css.indexOf(`${selector} {`);
  if (start < 0) throw new Error(`No "${selector}" block in globals.css`);
  const block = css.slice(start, css.indexOf('}', start));
  return Object.fromEntries(
    [...block.matchAll(/--([a-z-]+):\s*(#[0-9a-f]{6})\s*;/gi)].map((m) => [m[1]!, m[2]!]),
  );
}

const themes = {
  light: tokens(':root'),
  dark: tokens("[data-theme='dark']"),
};

// [foreground, background, minimum ratio, why]
const pairs: [string, string, number, string][] = [
  ['ink', 'paper', 4.5, 'body and Quran text'],
  ['ink', 'paper-raised', 4.5, 'text in the player bar, menus, sheets'],
  ['ink', 'paper-sunken', 4.5, 'text typed into inputs'],
  ['ink', 'accent-soft', 4.5, 'Quran text in the current-Ayah band'],
  ...(['gold', 'green', 'blue', 'rose'] as const).map((color): [string, string, number, string] => [
    'ink',
    `mark-${color}`,
    7,
    `Quran text the reader highlighted in ${color}`,
  ]),
  ['ink-muted', 'paper', 4.5, 'secondary text'],
  ['ink-muted', 'paper-raised', 4.5, 'secondary text on raised surfaces'],
  ['ink-muted', 'paper-sunken', 4.5, 'secondary text in inputs'],
  ['accent', 'paper', 4.5, 'links and accent text'],
  ['accent', 'paper-raised', 4.5, 'links on raised surfaces'],
  ['accent', 'accent-soft', 4.5, 'links in selected rows'],
  ['paper', 'accent', 4.5, 'label on a primary button'],
  ['danger', 'paper', 4.5, 'error text'],
  ['danger', 'paper-raised', 4.5, 'error text on raised surfaces'],
  ['ink-faint', 'paper', 3, 'disabled and decorative only, never essential text'],
  ['gilt', 'paper', 3, 'Ayah markers (non-text)'],
];

describe.each(Object.entries(themes))('%s theme tokens', (_name, theme) => {
  it('defines every token of the design system', () => {
    expect(Object.keys(theme).sort()).toEqual(Object.keys(themes.light).sort());
  });

  it.each(pairs)('%s on %s ≥ %s:1 (%s)', (fg, bg, min) => {
    const ratio = contrastRatio(theme[fg]!, theme[bg]!);
    expect(ratio, `${fg} on ${bg} is ${ratio.toFixed(2)}:1`).toBeGreaterThanOrEqual(min);
  });
});

describe('contrastRatio', () => {
  it('matches WCAG reference values', () => {
    expect(contrastRatio('#000000', '#ffffff')).toBeCloseTo(21, 5);
    expect(contrastRatio('#777777', '#ffffff')).toBeCloseTo(4.48, 2);
  });
});
