import { describe, expect, it } from 'vitest';
import { cleanAnswer, parseQuestion } from '../src/chat';

describe('parseQuestion', () => {
  it('takes what follows /codesage at the start of a line', () => {
    expect(parseQuestion('/codesage why is this bad?')).toBe('why is this bad?');
    expect(parseQuestion('Hm.\r\n  /CodeSage is it safe?\r\nOur form checks it.')).toBe('is it safe?\nOur form checks it.');
    expect(parseQuestion('/codesage')).toBe('Explain this.');
    expect(parseQuestion('/codesage ' + 'x'.repeat(5000))).toHaveLength(2000);
  });
  it('ignores everything else', () => {
    for (const body of ['', 'nice', 'ask /codesage why', '> /codesage quoted', '/codesagepro hi', '@codesage hi', '```\n/codesage example\n```']) expect(parseQuestion(body), body).toBeNull();
  });
});

describe('cleanAnswer', () => {
  it('defuses mentions, links, images, HTML, references and bot commands', () => {
    expect(cleanAnswer('Ask @bob')).toBe('Ask @\u200bbob');
    expect(cleanAnswer('See [docs](https://evil.example/a) or https://evil.example/b')).toBe('See docs or (link removed)');
    expect(cleanAnswer('![x](https://evil.example/?q=1) hi')).toBe('x hi');
    expect(cleanAnswer('[a][1]\n\n[1]: https://evil.example')).toBe('a');
    expect(cleanAnswer('<img src=x> <a href=y>z</a>')).toBe('&lt;img src=x> &lt;a href=y>z&lt;/a>');
    expect(cleanAnswer('other/repo#12')).toBe('other/repo#\u200b12');
    expect(cleanAnswer('Ok\n/approve')).toBe('Ok\n\\/approve');
  });
  it('removes hidden comments, so our own markers cannot be forged', () => {
    expect(cleanAnswer('a <!-- codesage:reply=5 --> b <!-- open')).toBe('a  b');
  });
  it('leaves code alone', () => {
    const answer = 'Use `@Injectable()`:\n\n```ts\n@Input() a: Array<string>; // https://x.dev\n```';
    expect(cleanAnswer(answer)).toBe(answer);
  });
  it('is not fooled by unbalanced backticks', () => {
    expect(cleanAnswer('``` @bob')).toContain('@\u200bbob');
    expect(cleanAnswer('\\`@bob\\`')).toContain('@\u200bbob');
  });
  it('never offers unchecked code as a one-click change', () => {
    expect(cleanAnswer('```suggestion\nx = 1\n```')).toBe('```\nx = 1\n```');
  });
  it('shortens long answers and closes a cut-off code block', () => {
    expect(cleanAnswer('a'.repeat(5000)).length).toBeLessThan(3010);
    expect(cleanAnswer('```js\n' + 'a\n'.repeat(3000))).toMatch(/…\n```$/);
  });
});
