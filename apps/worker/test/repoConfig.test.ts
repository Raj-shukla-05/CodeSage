import { describe, expect, it } from 'vitest';
import { EMPTY_CONFIG, ignoreMatcher, parseRepoConfig } from '../src/pr/repoConfig';

describe('parseRepoConfig', () => {
  it('reads every setting', () => {
    expect(parseRepoConfig('ignore: ["docs/**"]\nstrictness: strict\nrules:\n  - Use cents.\n  - No any.\nauto_post: false')).toEqual({
      ignore: ['docs/**'], strictness: 'strict', rules: '- Use cents.\n- No any.', forcePreview: true, notes: [],
    });
  });
  it('treats a missing or empty file as no settings', () => {
    expect(parseRepoConfig(null)).toEqual(EMPTY_CONFIG);
    expect(parseRepoConfig('# nothing yet\n')).toMatchObject({ ignore: [], rules: '', forcePreview: false, notes: [] });
  });
  it('waits for approval and explains when the file is wrong', () => {
    for (const text of ['a: [', '- a list', 'strictness: harsh', 'ignore: docs', 'ignore: ["!src/**"]', 'rules: ' + 'x'.repeat(2001), 'x'.repeat(20_001), 'auto_post: "false"']) {
      const c = parseRepoConfig(text);
      expect(c, text.slice(0, 30)).toMatchObject({ ignore: [], rules: '', forcePreview: true });
      expect(c.notes).toHaveLength(1);
    }
  });
  it('mentions unknown settings without letting them add markup', () => {
    expect(parseRepoConfig('strictnes: strict\n"@bob ![x](http://e)": 1').notes[0]).toBe('`.codesage.yml`: unknown settings were skipped (strictnes, bob !x(http://e))');
  });
  it('survives a YAML alias bomb', () => {
    const bomb = 'a: &a [x,x,x,x,x,x,x,x,x]\n' + 'bcdefgh'.split('').map((k, i) => k + ': &' + k + ' [' + Array(9).fill('*' + 'abcdefg'[i]).join(',') + ']').join('\n');
    expect(parseRepoConfig(bomb).forcePreview).toBe(true);
  });
});

describe('ignoreMatcher', () => {
  const hit = (pattern: string, path: string) => ignoreMatcher([pattern])(path);
  it.each([
    ['docs/**', 'docs/a/b.md'], ['docs/', 'docs/a.md'], ['docs', 'pkg/docs/a.md'], ['/docs', 'docs/a.md'], ['./docs', 'docs/a.md'],
    ['*.md', 'a/b/README.md'], ['**/*.test.ts', 'a.test.ts'], ['**/*.test.ts', 'x/y/a.test.ts'], ['src/*.ts', 'src/a.ts'],
    ['src/**/*.{test,spec}.ts', 'src/a/b.spec.ts'], ['file?.js', 'file1.js'], ['**', 'anything.ts'], ['.github/**', '.github/x.yml'], ['src/**/gen/**', 'src/gen/a.ts'],
  ])('%s matches %s', (pattern, path) => expect(hit(pattern, path)).toBe(true));
  it.each([
    ['docs/**', 'src/docs.ts'], ['/docs', 'pkg/docs/a.md'], ['src/*.ts', 'src/a/b.ts'], ['*.md', 'a.mdx'], ['a+(b)', 'abb'], ['src/a.ts', 'src/a.tsx'], ['file?.js', 'file10.js'],
  ])('%s does not match %s', (pattern, path) => expect(hit(pattern, path)).toBe(false));
  it('stays fast on hostile patterns', () => {
    const started = Date.now();
    ignoreMatcher(['*a'.repeat(90) + 'b', '**/'.repeat(60) + 'x', '{a,b}'.repeat(30)])(('a'.repeat(200) + '/').repeat(15) + 'z');
    expect(Date.now() - started).toBeLessThan(500);
  });
});
