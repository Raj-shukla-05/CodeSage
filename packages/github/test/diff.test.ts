import { describe, expect, it } from 'vitest';
import { numberPatch, parsePatch, touchedLines } from '../src/diff';

const patch = [
  '@@ -1,4 +1,5 @@',
  ' const a = 1;',
  '-const b = 2;',
  '+const b = 3;',
  '+const c = 4;',
  ' export { a };',
  '\\ No newline at end of file',
  '@@ -20,2 +21,3 @@ function x() {',
  ' return a;',
  '+// added',
  ' }',
].join('\n');

describe('parsePatch', () => {
  it('maps new-file line numbers, added flags and hunks', () => {
    const { lines, addedCount } = parsePatch(patch);
    expect(addedCount).toBe(3);
    expect(lines.get(1)).toMatchObject({ text: 'const a = 1;', added: false, hunk: 0 });
    expect(lines.get(2)).toMatchObject({ text: 'const b = 3;', added: true, hunk: 0 });
    expect(lines.get(3)).toMatchObject({ text: 'const c = 4;', added: true });
    expect(lines.get(4)).toMatchObject({ text: 'export { a };', added: false });
    expect(lines.get(22)).toMatchObject({ text: '// added', added: true, hunk: 1 });
    expect(lines.has(5)).toBe(false); // between hunks: not commentable
  });

  it('handles a missing patch', () => {
    expect(parsePatch(undefined).lines.size).toBe(0);
  });
});

describe('touchedLines', () => {
  it('has the added lines and the lines around a deletion', () => {
    expect([...touchedLines(patch)].sort((a, b) => a - b)).toEqual([1, 2, 3, 22]);
    expect([...touchedLines('@@ -5,3 +5,2 @@\n a\n-check()\n use()')]).toEqual([5, 6]);
  });
});

describe('numberPatch', () => {
  it('prefixes new-file numbers and marks added and removed lines', () => {
    const out = numberPatch(patch).split('\n');
    expect(out).toContain('2 + const b = 3;');
    expect(out).toContain('    - const b = 2;');
    expect(out).toContain('1   const a = 1;');
    expect(out).toContain('22 + // added');
    expect(out.some((l) => l.startsWith('\\'))).toBe(false);
  });
});
