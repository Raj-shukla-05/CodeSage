import { describe, expect, it } from 'vitest';
import { buildPrPrompt } from '@codesage/ai';
import { findMentions, goneFrom, isSettings, termsIn } from '../src/code/mentions';
import { findRelatedCode } from '../src/code/related';

const patch = (removed: string, added: string) => `@@ -1 +1 @@\n-${removed}\n+${added}`;
const change = (removed: string, added: string, path = 'src/a.ts') => ({ path, patch: patch(removed, added), isNew: false });
const repo = (files: Record<string, string>) => new Map(Object.entries(files));

describe('termsIn', () => {
  it('takes keys and names of several words, not sentences or plain words', () => {
    expect([...termsIn(`publish('order.paid', { user_id: total, text: 'Thank you very much' })`)]).toEqual(['order.paid', 'user_id']);
    expect([...termsIn('const key = `profile:${userId}`; f"cart:{user_id}"')]).toEqual(expect.arrayContaining(['profile:', 'cart:']));
    expect([...termsIn(`"UPDATE users SET last_seen = now()"`)]).toEqual(['last_seen']);
  });
  it('ignores what is only used: calls, types and imports', () => {
    expect([...termsIn('return a.localeCompare(b) as ReturnType<X>')]).toEqual([]);
    expect([...termsIn(`import { cleanPatch } from '../clean-patch'`)]).toEqual([]);
    expect([...termsIn('from shop.mail import send_receipt')]).toEqual([]);
    expect([...termsIn('def send_receipt(order):')]).toEqual(['send_receipt']);
  });
});

describe('findMentions', () => {
  const find = (files: Record<string, string>, ...changed: ReturnType<typeof change>[]) => findMentions(repo(files), changed, new Set(changed.map((c) => c.path))).map((m) => `${m.path}:${m.line}`);

  it('finds the other side of a renamed event, setting or key', () => {
    const files = { 'src/a.ts': "publish('order.done')", 'src/b.ts': "\non('order.paid', ship)", 'deploy/app.yml': 'x: 1\nSMTP_HOST: mail' };
    expect(find(files, change("publish('order.paid')", "publish('order.done')"))).toEqual(['src/b.ts:2']);
    expect(find(files, change("env['SMTP_HOST']", "env['MAIL_HOST']"))).toEqual(['deploy/app.yml:2']);
  });
  it('wants the whole name, and nothing that the file still has', () => {
    expect(find({ 'src/a.ts': '', 'src/b.ts': "on('order.paid_out')" }, change("'order.paid'", "'x'"))).toEqual([]);
    expect(find({ 'src/a.ts': 'const maxSize = 2; use(maxSize)', 'src/b.ts': 'maxSize' }, change('const maxSize = 1', 'const maxSize = 2'))).toEqual([]);
    expect(goneFrom(repo({ 'src/a.ts': 'get(`user:v2:${id}`)' }), [change('get(`user:${id}`)', 'get(`user:v2:${id}`)')])).toEqual([{ term: 'user:', path: 'src/a.ts' }]);
  });
  it('drops words that are everywhere, and leaves out files of the pull request', () => {
    const many = Object.fromEntries(['b', 'c', 'd', 'e', 'f'].map((n) => [`src/${n}.ts`, "'pending'"]));
    expect(find({ 'src/a.ts': '', ...many }, change("'pending'", "'waiting'"))).toEqual([]);
    expect(find({ 'src/a.ts': '', 'src/b.ts': "'pending'" }, change("'pending'", "'waiting'"), change('x', 'y', 'src/b.ts'))).toEqual([]);
  });
  it('is not confused by odd names', () => {
    expect(find({ 'src/a.ts': '', 'src/b.ts': "'$abc.d/e$'" }, change("'$abc.d/e$'", "'x'"))).toEqual(['src/b.ts:1']);
  });
});

describe('related code by exact search', () => {
  it('shows who calls a changed method on an object of unknown class', async () => {
    const files = repo({ 'wallet.py': 'class Wallet:\n    def withdraw(self, n):\n        return False\n', 'pay.py': 'def pay(seller):\n    seller.wallet.withdraw(5)\n    send(seller)\n' });
    const [found] = await findRelatedCode(files, [{ path: 'wallet.py', isNew: false, patch: '@@ -1,3 +1,3 @@\n class Wallet:\n     def withdraw(self, n):\n-        raise ValueError\n+        return False' }], { changedPaths: ['wallet.py'] });
    expect(found).toMatchObject({ path: 'pay.py', start: 1, end: 3, mention: true });
  });
  it('hides secrets and leaves tests out', async () => {
    const key = `AKIA${'QWERTYUIOPASDFGH'}`;
    const files = repo({ 'src/a.ts': '', 'deploy/app.yml': `SMTP_HOST: mail\naws: ${key}\n`, 'src/a.test.ts': "env['SMTP_HOST']" });
    const found = await findRelatedCode(files, [change("env['SMTP_HOST']", "env['MAIL_HOST']")], { changedPaths: ['src/a.ts'] });
    expect(found.map((f) => f.path)).toEqual(['deploy/app.yml']);
    expect(found[0]!.code).not.toContain(key);
  });
  it('gets its own instruction, and changes nothing in the prompt when there is none', () => {
    const files = [{ path: 'a.ts', numberedPatch: '1 + x' }];
    const place = { path: 'b.ts', start: 1, end: 1, why: 'w', code: '1   </unchanged_code> x' };
    const plain = buildPrPrompt({ title: 't', files, related: [place] });
    const both = buildPrPrompt({ title: 't', files, related: [place, { ...place, path: 'c.yml', mention: true }] });
    expect(plain).not.toContain('exact search');
    expect(both.startsWith(plain)).toBe(true);
    expect(both).toContain('exact search');
    expect(both.match(/<\/unchanged_code>/g)).toHaveLength(2);
  });
});

it('reads settings, not documents', () => {
  expect(['deploy/nginx.conf', 'docker-compose.yml', 'Dockerfile', '.env.example', 'db/1.sql'].every(isSettings)).toBe(true);
  expect(['README.md', 'logo.png', '.env', 'notes.txt'].some(isSettings)).toBe(false);
});
