import { generateKeyPairSync } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { cleanPatch, cleanText, HIDDEN, hideSecrets, planWebhook } from '../src';

// Made up, and put together here: written out in full they would look like real leaks to GitHub.
const random = (n: number) => Array.from({ length: n }, (_, i) => 'aZ3kQ9mB7xW2pL5vT8cR1nY6dF4hJ0sG'[(i * 7 + 3) % 32]).join('');
const pem = (kind = 'RSA PRIVATE') => ['-----BEGIN', `${kind} KEY-----\n${`${random(64)}\n`.repeat(5)}${random(22)}==\n-----END`, `${kind} KEY-----`].join(' ');
const jwt = [Buffer.from('{"alg":"HS256"}').toString('base64url'), Buffer.from('{"sub":"1234"}').toString('base64url'), random(43)].join('.');

const known: [string, string][] = [
  ['a GitHub token', `ghp_${random(36)}`],
  ['a GitLab token', `glpat-${random(20)}`],
  ['an AWS access key', `AKIA${random(16).toUpperCase()}`],
  ['a Stripe live key', `sk_live_${random(24)}`],
  ['a Slack token', `xoxb-${'1'.repeat(12)}-${random(24)}`],
  ['a Google API key', `AIza${random(35)}`],
  ['a SendGrid key', `SG.${random(22)}.${random(43)}`],
  ['a Resend key', `re_${random(8)}_${random(24)}`],
  ['an npm token', `npm_${random(36)}`],
  ['a Groq key', `gsk_${random(52)}`],
  ['an AI provider key', `sk-proj-${random(48)}`],
  ['an AI provider key', `sk-ant-api03-${random(60)}`],
];
const add = (...lines: string[]) => `@@ -0,0 +1,${lines.length} @@\n${lines.map((l) => `+${l}`).join('\n')}`;
const one = (line: string, path = 'src/a.ts') => cleanPatch(add(line), path);

describe('finding secrets', () => {
  it.each(known)('%s, wherever it is', (what, secret) => {
    for (const path of ['src/a.ts', 'test/a.test.ts', 'README.md']) {
      const r = one(`client(${JSON.stringify(secret)}) // ${secret}`, path);
      expect(r.patch).toBe(add(`client("${HIDDEN}") // ${HIDDEN}`));
      expect(r.added[0]).toEqual({ what, known: true, line: 1, endLine: 1 });
    }
  });

  it.each([
    ['const password = "Tr0ub4dor&3";', 'src/a.ts'],
    ['const dbPassword: string = `hunter2`;', 'src/a.ts'],
    ['{ "password": "blue-Horse-77!" }', 'config.json'],
    ["settings['db_password'] = 'blue-Horse-77!'", 'settings.py'],
    ['SMTP_PASSWORD=blue-Horse-77', '.env'],
    [`api_key: "${random(32)}",`, 'src/a.ts'],
    [`CREATE USER app WITH PASSWORD '${random(12)}';`, 'db/setup.sql'],
    [`CREATE USER app IDENTIFIED BY 'blue-Horse-77';`, 'db/setup.sql'],
    [`DB_PASSWORD=${random(12)}`, '.env.production'],
    [`  password: ${random(12)}  # main`, 'deploy/app.yml'],
    [`export API_TOKEN=${random(24)}`, 'run.sh'],
    [`connect("postgres://admin:${random(12)}@db.acme.io:5432/x")`, 'src/a.ts'],
    ['url = "postgres://admin:letmein@db.acme.io/x"', 'src/a.ts'],
    [`fetch(u, { headers: { Authorization: "Bearer ${random(30)}" } })`, 'src/a.ts'],
    [`const session = "${jwt}"`, 'src/a.ts'],
  ])('a value only its name or place gives away: %s', (line, path) => {
    const r = one(line, path);
    expect(r.added).toEqual([{ what: expect.any(String), known: false, line: 1, endLine: 1 }]);
    expect(r.patch).toContain(HIDDEN);
    // The code around it stays readable.
    expect(r.patch.slice(0, 26)).toBe(add(line).slice(0, 26));
    // In tests it is most likely made up: hidden, not reported.
    if (!path.startsWith('.')) expect(one(line, `test/${path}`)).toMatchObject({ patch: r.patch, added: [] });
  });

  it.each([
    'const password = process.env.DB_PASSWORD;',
    'const password = await prompt("Enter your password 1");',
    'if (password === "") throw new Error("password: required");',
    'password: "your-password-1",',
    'const { nextPageToken } = { nextPageToken: "cursor_id" };',
    'apiKey: "x-api-key-v2",',
    'token: "refresh_token",',
    'DATABASE_URL="postgres://codesage:codesage@localhost:5433/codesage"',
    'const url = "https://user:password@example.com";',
    `const hash = "sha512-${random(80)}==";`,
    'const id = "3f2b8c1e-9d4a-4c6b-8e7f-1a2b3c4d5e6f";',
    'className="sk-loading-indicator-wrapper-with-long-name"',
    "if (!key.startsWith('-----BEGIN PRIVATE KEY-----')) throw new Error();",
    "key.replace('-----BEGIN PRIVATE KEY-----', '').replace('-----END PRIVATE KEY-----', '')",
    'const key = "AKIAIOSFODNN7EXAMPLE";',
  ])('leaves normal code alone: %s', (line) => {
    expect(one(line)).toEqual({ patch: add(line), added: [], older: false });
  });

  it('hides a password that is only words, without calling it a leak', () => {
    expect(one('password: "correcthorse"')).toEqual({ patch: add(`password: "${HIDDEN}"`), added: [], older: false });
  });

  it('does not read unquoted values in code as settings', () => {
    expect(one('password = settings.db_password2').patch).toContain('settings.db_password2');
  });

  it('is quick on very long lines', () => {
    const started = Date.now();
    for (const s of ['a', 'password', 'a:', '://', 'eyJ', 'sk-', 'token=', ' ', 'eyJ-', '-----BEGIN PRIVATE KEY-----\n', 'AAAAAAAAAAAAAAAAAAAA\n-----END PRIVATE KEY-----']) hideSecrets(s.repeat(200_000 / s.length));
    expect(Date.now() - started).toBeLessThan(3000);
  });
});

describe('private keys', () => {
  it('hides every line, reports it once and keeps the line numbers', () => {
    const r = cleanPatch(add('const a = 1;', ...`const key = \`${pem()}\`;`.split('\n'), 'const b = 2;'), 'src/a.ts');
    expect(r.added).toEqual([{ what: 'a private key', known: true, line: 2, endLine: 9 }]);
    expect(r.patch).toBe(add('const a = 1;', `const key = \`${HIDDEN}`, ...Array(6).fill(HIDDEN), `${HIDDEN}\`;`, 'const b = 2;'));
  });

  it('works with a real key, in one string with \\n, and for any kind', () => {
    const { privateKey } = generateKeyPairSync('ec', { namedCurve: 'P-256', privateKeyEncoding: { type: 'pkcs8', format: 'pem' }, publicKeyEncoding: { type: 'spki', format: 'pem' } });
    expect(one(`const k = ${JSON.stringify(privateKey.trim())};`).patch).toBe(add(`const k = "${HIDDEN}";`));
    expect(one(JSON.stringify(pem('OPENSSH PRIVATE'))).added).toHaveLength(1);
  });

  it('hides the rest when the patch shows only one end', () => {
    const lines = pem().split('\n');
    const start = cleanPatch(add(...lines.slice(0, 4)), 'a.pem').patch;
    const end = cleanPatch(add('x = 1', ...lines.slice(-4)), 'a.pem').patch;
    for (const p of [start, end]) expect(p).not.toContain(random(10));
    expect(end).toContain('+x = 1');
  });
});

describe('cleanPatch', () => {
  const secret = `ghp_${random(36)}`;

  it('hides secrets on added, removed and unchanged lines and in the hunk header', () => {
    const patch = [`@@ -10,3 +20,3 @@ const t = "${secret}"`, ` const old = "${secret}";`, `-const gone = "${secret}";`, `+const mine = "${secret}";`, ' done();', '\\ No newline at end of file'].join('\n');
    const r = cleanPatch(patch, 'src/a.ts');
    expect(r.patch).toBe(patch.replaceAll(secret, HIDDEN));
    expect(r).toMatchObject({ added: [{ line: 21, endLine: 21 }], older: true });
  });

  it('returns nothing that contains the secret, or a part of it', () => {
    const r = JSON.stringify(one(`const t = "${secret}"`));
    for (let i = 0; i + 6 <= secret.length; i++) expect(r).not.toContain(secret.slice(i, i + 6));
  });

  it('gives back a patch without secrets unchanged, also a second time', () => {
    const patch = '@@ -1,2 +1,2 @@\n a\r\n-b\n+c\n\n@@ -9 +9 @@ fn()\n+d';
    expect(cleanPatch(patch, 'a.ts')).toEqual({ patch, added: [], older: false });
    const cleaned = one(`password = "${random(12)}"`).patch;
    expect(cleanPatch(cleaned, 'src/a.ts')).toEqual({ patch: cleaned, added: [], older: false });
  });
});

describe('cleanText', () => {
  it('hides secrets in pasted code and says on which lines they were', () => {
    const r = cleanText(`const a = 1;\nconst t = "ghp_${random(36)}";\nconst k = \`${pem()}\`;\nlogin({ password: "correcthorse" });`);
    expect(r.secrets).toEqual([{ what: 'a GitHub token', known: true, line: 2, endLine: 2 }, { what: 'a private key', known: true, line: 3, endLine: 10 }]);
    // The last one is only words: hidden, but not called a leak.
    expect(r.hidden).toBe(3);
    expect(r.text.split('\n')).toHaveLength(11);
    expect(r.text).toContain(`login({ password: "${HIDDEN}" });`);
  });

  it('knows a pasted .env file, and leaves variables in code alone', () => {
    const env = cleanText(`# main\nPORT=3000\n\nexport DB_PASSWORD=${random(12)}\n`);
    expect(env).toMatchObject({ text: `# main\nPORT=3000\n\nexport DB_PASSWORD=${HIDDEN}\n`, secrets: [{ line: 4 }], hidden: 1 });
    const code = 'import os\npassword = settings.db_password2\ntoken = request.token';
    expect(cleanText(code)).toEqual({ text: code, secrets: [], hidden: 0 });
  });
});

it('keeps secrets in titles and questions out of the queue', () => {
  const secret = `sk_live_${random(24)}`;
  const base = { installation: { id: 7 }, repository: { id: 9, full_name: 'a/b' } };
  const pr = { number: 3, state: 'open', title: `Use ${secret}`, head: { sha: 'abc' } };
  const plans = [
    planWebhook('pull_request', { ...base, action: 'opened', pull_request: pr }),
    planWebhook('pull_request_review_comment', { ...base, action: 'created', pull_request: pr, comment: { id: 1, body: `/codesage is ${secret} safe?`, user: { id: 5, login: 'dev', type: 'User' } } }),
  ];
  expect(plans.map((p) => p.kind)).toEqual(['review_pull_request', 'answer_question']);
  expect(JSON.stringify(plans)).not.toContain(secret);
  expect(JSON.stringify(plans)).toContain(`is ${HIDDEN} safe?`);
});
