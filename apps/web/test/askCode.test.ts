import { describe, expect, it } from 'vitest';
import { answerParts, askSchema, sourceLabel, sourceUrl, stepLabel } from '../src/lib/askCode';

describe('answerParts', () => {
  it('splits text, code, blocks, bold and references', () => {
    expect(answerParts('**Webhooks** use `verify()` [1].\n```ts\nx[1]\n```\nDone [2].', 2)).toEqual([
      { kind: 'strong', text: 'Webhooks' },
      { kind: 'text', text: ' use ' },
      { kind: 'code', text: 'verify()' },
      { kind: 'text', text: ' ' },
      { kind: 'ref', text: '1', source: 0 },
      { kind: 'text', text: '.\n' },
      { kind: 'block', text: 'x[1]' },
      { kind: 'text', text: '\nDone ' },
      { kind: 'ref', text: '2', source: 1 },
      { kind: 'text', text: '.' },
    ]);
  });
  it('makes no links from what the AI wrote', () => {
    const text = 'See [here](https://evil.test) ![x](https://evil.test/a.png) <a href="https://evil.test">y</a>';
    expect(answerParts(text, 3)).toEqual([{ kind: 'text', text }]);
  });
  it('leaves references without a source as text, and reads an unfinished block', () => {
    expect(answerParts('A [0] [4]', 3).every((p) => p.kind === 'text')).toBe(true);
    expect(answerParts('```\nabc', 0)).toEqual([{ kind: 'block', text: 'abc' }]);
  });
});

describe('sourceUrl', () => {
  const repo = 'https://github.com/acme/api';
  it('points to the lines of one version', () => {
    expect(sourceUrl(repo, 'abc', { path: 'src/a.ts', startLine: 3, endLine: 9 })).toBe(`${repo}/blob/abc/src/a.ts#L3-L9`);
    expect(sourceLabel({ path: 'a.ts', startLine: 3, endLine: 3 })).toBe('a.ts:3');
  });
  it('escapes odd paths and shows Markdown as text, so that the lines exist', () => {
    expect(sourceUrl(repo, 'abc', { path: 'app/[id]/a b#c.ts', startLine: 3, endLine: 3 })).toBe(`${repo}/blob/abc/app/%5Bid%5D/a%20b%23c.ts#L3`);
    expect(sourceUrl(repo, 'abc', { path: 'README.md', startLine: 1, endLine: 2 })).toBe(`${repo}/blob/abc/README.md?plain=1#L1-L2`);
  });
});

it('accepts only a real question about one repository', () => {
  expect(askSchema.safeParse({ repositoryId: 1, question: ' Where is it? ' }).data?.question).toBe('Where is it?');
  for (const bad of [null, {}, { repositoryId: 1, question: '    ?' }, { repositoryId: 1, question: 'x'.repeat(501) }, { repositoryId: '1', question: 'Where is it?' }]) expect(askSchema.safeParse(bad).success).toBe(false);
});

it('says what is happening', () => {
  expect(stepLabel({ status: 'queued', step: null })).toBe('Waiting for its turn');
  expect(stepLabel({ status: 'running', step: 'looking' })).toBe('Looking for more code');
  expect(stepLabel({ status: 'running', step: 'something new' })).toBe('Working on it');
});
