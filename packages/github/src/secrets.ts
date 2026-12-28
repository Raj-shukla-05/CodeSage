/**
 * Finds passwords and keys in code and replaces them, on this machine only.
 * Everything that leaves GitHub goes through here before it reaches the AI, the
 * database, the queue, a log or a comment. Rules started from RepoSentinel's scanner.
 *
 * What is returned never contains the secret, a part of it, or a hash of it: a hash
 * of a weak password can be guessed.
 */

export const HIDDEN = '[secret hidden]';

export interface SecretKind {
  /** What it is, for the comment: "a GitHub token". */
  what: string;
  /** Its format proves it, unlike a value that is only called "password". */
  known: boolean;
}

interface Found extends SecretKind {
  start: number;
  end: number;
  /** False: hidden to be safe, but too unsure to report. */
  report: boolean;
}

/** The headline of a comment about a secret. */
export const secretTitle = (s: SecretKind) => `This looks like ${s.what}${s.known ? '' : ' written in the code'}`;

/** What an AI says when it means "there is a password in the code". */
export const SAYS_SECRET = /hard-?\s?coded|expos|leak|embedded|commit|checked in|version control|source code|plain[ -]?text|placeholder|secret hidden/i;

export interface PatchSecret extends SecretKind {
  /** New-file lines the secret is on. */
  line: number;
  endLine: number;
}

export interface CleanPatch {
  patch: string;
  /** Secrets on lines this pull request adds. */
  added: PatchSecret[];
  /** Something was hidden on a removed or unchanged line: it is in the repository already. */
  older: boolean;
}

// ---- What a secret looks like ----

/** Group 1 is the secret. */
const KNOWN: [what: string, pattern: RegExp][] = [
  ['a GitHub token', /\b(gh[pousr]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{22,})/dg],
  ['a GitLab token', /\b(glpat-[A-Za-z0-9_-]{20,})/dg],
  ['an AWS access key', /\b((?:AKIA|ASIA)[0-9A-Z]{16})\b/dg],
  ['a Stripe live key', /\b([sr]k_live_[0-9A-Za-z]{16,})/dg],
  ['a webhook signing secret', /\b(whsec_[A-Za-z0-9+/=]{24,})/dg],
  ['a Slack token', /\b(xox[abeprs]-[0-9A-Za-z-]{12,})/dg],
  ['a Slack webhook address', /hooks\.slack\.com\/services\/(T[A-Z0-9]{1,20}\/B[A-Z0-9]{1,20}\/[A-Za-z0-9]{16,})/dg],
  ['a Google API key', /\b(AIza[0-9A-Za-z_-]{35})/dg],
  ['a Google client secret', /\b(GOCSPX-[0-9A-Za-z_-]{20,})/dg],
  ['a SendGrid key', /\b(SG\.[A-Za-z0-9_-]{16,100}\.[A-Za-z0-9_-]{16,})/dg],
  ['a Resend key', /\b(re_[A-Za-z0-9]{6,12}_[A-Za-z0-9]{20,})/dg],
  ['an npm token', /\b(npm_[A-Za-z0-9]{36})/dg],
  ['a PyPI token', /\b(pypi-[A-Za-z0-9_-]{50,})/dg],
  ['a Hugging Face token', /\b(hf_[A-Za-z0-9]{30,})/dg],
  ['a Groq key', /\b(gsk_[A-Za-z0-9]{40,})/dg],
  ['a DigitalOcean token', /\b(do[opr]_v1_[a-f0-9]{64})/dg],
  ['a Shopify token', /\b(shp(?:at|ca|pa|ss)_[a-fA-F0-9]{32})/dg],
  ['a Telegram bot token', /\b(\d{8,10}:AA[A-Za-z0-9_-]{33})/dg],
  // OpenAI, Anthropic and OpenRouter
  ['an AI provider key', /\b(sk-(?=[A-Za-z_-]{0,200}\d)[A-Za-z0-9_-]{32,})/dg],
];
const JWT = /\b(eyJ[A-Za-z0-9_-]{8,1000}\.eyJ[A-Za-z0-9_-]{8,8000}\.[A-Za-z0-9_-]{8,})/dg;
const BEARER = /\b(?:Bearer|Basic)\s+([A-Za-z0-9._~+/=-]{20,500})/dg;
const URL_LOGIN = /\b[a-z][a-z0-9+.-]{1,20}:\/\/[^\s:@/'"`]{0,80}:([^\s@/'"`]{3,200})@([\w.-]+)/dgi;

const PASSWORD_NAME = 'password|passwd|passphrase|passwort|pwd|secret';
const KEY_NAME = 'api[_-]?key|secret[_-]?key|access[_-]?key|private[_-]?key|signing[_-]?key|encryption[_-]?key|auth[_-]?key|token|credential';
/** The name ends here, then maybe a type, then = or : and a quoted value. */
const QUOTED = new RegExp(`(${PASSWORD_NAME}|${KEY_NAME})["'\\]]{0,2}\\s{0,20}(?::\\s{0,5}[\\w<>|]{1,20}\\s{0,5}=|:=|=>|={1,3}|:)\\s{0,20}(["'\`])([^"'\`\\s]{6,300})\\2`, 'dgi');
/** Settings files: NAME=value or name: value, up to the end of the line. */
const UNQUOTED = new RegExp(`^[ \\t]*(?:export[ \\t]+|ENV[ \\t]+|ARG[ \\t]+|-[ \\t]+)?[\\w.-]{0,80}?(${PASSWORD_NAME}|${KEY_NAME})[ \\t]*[=:][ \\t]*([^\\s"'\`#;,(){}<>$\\[\\]!&*|][^\\s"'\`#;,(){}<>$\\[\\]]{5,300})[ \\t]*(?:#.*)?$`, 'dgim');
/** SQL: IDENTIFIED BY 'x', WITH PASSWORD 'x' */
const SQL_LOGIN = /\b(?:IDENTIFIED\s{1,20}BY|(PASSWORD))\s{1,20}'([^'\s]{6,300})'/dgi;
const SETTINGS_FILE = /(^|\/)(\.env[^/]*|[^/]*\.(env|ya?ml|properties|ini|conf|cfg|toml|sh|bash|tfvars)|Dockerfile[^/]*|\.npmrc|\.netrc)$/i;
/** Made-up values live here, so only a known format is worth a comment. */
/** Files where a password or risky code is usually only an example. */
export const isTestOrDocs = (path: string) => TEST_OR_DOCS.test(path);
const TEST_OR_DOCS = /(^|\/)(tests?|__tests__|specs?|e2e|fixtures?|mocks?|__mocks__|examples?|docs?)\/|[._-](test|spec|example|sample|template)(\.|$)|\.(md|mdx|rst|txt)$/i;

const PLACEHOLDER = /example|sample|dummy|placeholder|replace[_-]?(me|with|this)|change[_-]?(me|this|it)|your[_-]|<|\*{4}|x{5}|\.\.\.|redacted|process\.env|os\.environ|\$\{|\{\{|not[_-]?a[_-]?real|fake[_-]/i;
const COMMON = /^(pass(word|wd)?|secret|user(name)?|admin|root|test|null|none|undefined|true|false|string|required|token|(.)\2+)$/i;
const isPlaceholder = (v: string) => PLACEHOLDER.test(v) || /^(.)\1+$/.test(v) || /^\$2[aby]\$/.test(v);

/** "refresh_token", "errors.password.short", "api-key-v2": words, not random characters. */
const isWords = (v: string) => v.split(/[-_./:]/).every((p) => /^(?:[a-z]*|[A-Z]*|[a-zA-Z][a-z]+(?:[A-Z][a-z]+)*|v?\d{1,3})$/.test(p));

/** Bits per character: how random it looks. */
function entropy(v: string): number {
  const counts = new Map<string, number>();
  for (const c of v) counts.set(c, (counts.get(c) ?? 0) + 1);
  return [...counts.values()].reduce((sum, n) => sum - (n / v.length) * Math.log2(n / v.length), 0);
}

const isLocal = (host: string) => !host.includes('.') || host === '127.0.0.1' || host === '0.0.0.0';

/** Is this value, given to something with such a name, a secret? */
function judge(name: string, value: string): { report: boolean } | null {
  if (isPlaceholder(value) || COMMON.test(value)) return null;
  const words = isWords(value);
  if (new RegExp(`^(?:${PASSWORD_NAME})$`, 'i').test(name)) return { report: !words || /\d/.test(value) };
  // Names of keys and tokens are everywhere ("nextPageToken: 'cursor_id'"): the value must look random.
  return !words && value.length >= 16 && /\d/.test(value) && /[a-z]/i.test(value) && entropy(value) >= 3 ? { report: true } : null;
}

// ---- Private keys: several lines, and a patch may show only one end ----

const PEM = /-----(BEGIN|END) (?:[A-Z0-9]+ ){0,3}PRIVATE KEY(?: BLOCK)?-----/g;
const KEY_LINE = /^[\s"'`+,;\\n]*(?:(?:Proc-Type|DEK-Info|Version|Comment): .*|[A-Za-z0-9+/=]{16,}|[A-Za-z0-9+/]{1,15}={0,2})?(?:\\r|\\n|[\s"'`+,;\\])*$/;
const MAX_KEY = 20_000;

function privateKeys(text: string): Found[] {
  const out: Found[] = [];
  const marks = [...text.matchAll(PEM)];
  for (let i = 0; i < marks.length; i++) {
    const m = marks[i]!;
    let start = m.index;
    let end = m.index + m[0].length;
    const next = marks[i + 1];
    if (m[1] === 'BEGIN' && next?.[1] === 'END' && next.index - start < MAX_KEY) {
      end = next.index + next[0].length;
      i++;
    } else if (m[1] === 'BEGIN') {
      end += /^(?:[A-Za-z0-9+/=]|\\r|\\n)*/.exec(text.slice(end, end + MAX_KEY))![0].length;
      for (;;) {
        if (text[end] !== '\n') break;
        const stop = text.indexOf('\n', end + 1);
        const line = text.slice(end + 1, stop < 0 ? text.length : stop);
        if (!KEY_LINE.test(line)) break;
        end += 1 + line.length;
        if (stop < 0) break;
      }
    } else {
      // Never past the marker before this one, so many markers can't make it search the same text again and again.
      const floor = Math.max(i ? marks[i - 1]!.index + marks[i - 1]![0].length : 0, start - MAX_KEY);
      while (start > floor && /[A-Za-z0-9+/=\\]/.test(text[start - 1]!)) start--;
      while (start - 1 > floor && text[start - 1] === '\n') {
        const from = Math.max(text.lastIndexOf('\n', start - 2) + 1, floor);
        if (!KEY_LINE.test(text.slice(from, start - 1))) break;
        start = from;
      }
    }
    // Code that only mentions the header, such as key.startsWith('-----BEGIN ...'), has no key in it.
    if (/[A-Za-z0-9+/]{40}/.test(text.slice(start, end))) out.push({ start, end, what: 'a private key', known: true, report: true });
  }
  return out;
}

// ---- Searching ----

const isJwt = (token: string) => {
  try {
    return typeof JSON.parse(Buffer.from(token.split('.')[0]!, 'base64url').toString('utf8')).alg === 'string';
  } catch {
    return false;
  }
};

/** Every secret in the text, in order and without overlaps. */
function find(text: string, path?: string): Found[] {
  const found: Found[] = privateKeys(text);
  const add = (m: RegExpMatchArray, group: number, kind: Omit<Found, 'start' | 'end'>) => {
    const [start, end] = m.indices![group]!;
    found.push({ start, end, ...kind });
  };
  const inTests = path !== undefined && TEST_OR_DOCS.test(path);
  for (const [what, pattern] of KNOWN) {
    for (const m of text.matchAll(pattern)) if (!isPlaceholder(m[1]!)) add(m, 1, { what, known: true, report: true });
  }
  for (const m of text.matchAll(JWT)) if (isJwt(m[1]!)) add(m, 1, { what: 'a login token (JWT)', known: false, report: !inTests });
  for (const m of text.matchAll(URL_LOGIN)) {
    const value = m[1]!;
    if (/[{}<>]|^\$/.test(value) || isPlaceholder(value) || COMMON.test(value)) continue;
    // docker-compose defaults such as app:app@localhost open nothing.
    if (isLocal(m[2]!) && isWords(value)) continue;
    add(m, 1, { what: 'a password in an address', known: false, report: !inTests });
  }
  for (const m of text.matchAll(BEARER)) if (/\d/.test(m[1]!) && !isWords(m[1]!) && !isPlaceholder(m[1]!)) add(m, 1, { what: 'an access token', known: false, report: !inTests });
  const named = (m: RegExpMatchArray, group: number) => {
    const verdict = judge(m[1] ?? 'password', m[group]!);
    if (verdict) add(m, group, { what: 'a password or key', known: false, report: verdict.report && !inTests });
  };
  for (const m of text.matchAll(QUOTED)) named(m, 3);
  for (const m of text.matchAll(SQL_LOGIN)) named(m, 2);
  if (path === undefined || SETTINGS_FILE.test(path)) for (const m of text.matchAll(UNQUOTED)) named(m, 2);

  // The first rule that matched a place names it; a wider match is still hidden completely.
  const out: Found[] = [];
  for (const f of found.map((x, i) => ({ x, i })).sort((a, b) => a.x.start - b.x.start || a.i - b.i).map(({ x }) => x)) {
    const last = out.at(-1);
    if (!last || f.start >= last.end) out.push({ ...f });
    else {
      const best = f.known && !last.known ? f : last;
      Object.assign(last, { what: best.what, known: best.known, report: last.report || f.report, end: Math.max(last.end, f.end) });
    }
  }
  return out;
}

/** Replaces the found places and keeps every line break, so line numbers stay right. */
function replace(text: string, found: Found[]): string {
  let out = '';
  let at = 0;
  for (const f of found) {
    out += text.slice(at, f.start) + text.slice(f.start, f.end).split('\n').map((l) => (l.trim() ? HIDDEN : l)).join('\n');
    at = f.end;
  }
  return out + text.slice(at);
}

/** Text without its secrets: a title, a question, a comment, a settings file. */
export const hideSecrets = (text: string, path?: string): string => replace(text, find(text, path));

export interface CleanText {
  text: string;
  /** The ones worth reporting, with their lines. */
  secrets: PatchSecret[];
  /** How many places were hidden, reported or not. */
  hidden: number;
}

/** Someone pasted a .env file: nothing but NAME=value lines and comments. */
const isSettings = (text: string) => text.split('\n').every((l) => /^\s*(?:#.*|(?:export\s+)?[A-Z][A-Z0-9_]*\s*=.*)?$/.test(l));

/** Code that somebody pasted, without its secrets. */
export function cleanText(text: string): CleanText {
  // Without a file name, "password = settings.password" must not count as a settings line.
  const found = find(text, isSettings(text) ? '.env' : 'pasted');
  const lineAt = (offset: number) => text.slice(0, offset).split('\n').length;
  return {
    text: replace(text, found),
    secrets: found.filter((f) => f.report).map((f) => ({ what: f.what, known: f.known, line: lineAt(f.start), endLine: lineAt(f.end) })),
    hidden: found.length,
  };
}

const HUNK = /^@@ -\d+(?:,\d+)? \+(\d+)(?:,\d+)? @@/;

/** A patch from GitHub without its secrets, on added, removed and unchanged lines alike. */
export function cleanPatch(patch: string, path: string): CleanPatch {
  const rows = patch.split('\n').map((raw) => {
    // GitHub repeats a line of code after the second @@.
    const head = HUNK.exec(raw);
    const cut = head ? head[0].length : raw ? 1 : 0;
    return { mark: raw.slice(0, cut), text: raw.slice(cut), newLine: head ? Number(head[1]) : null };
  });
  const added: PatchSecret[] = [];
  let older = false;
  const out: string[] = [];
  let line = 0;

  for (let i = 0; i < rows.length; ) {
    // One hunk at a time: lines on both sides of a gap don't belong together.
    let stop = i + 1;
    while (stop < rows.length && rows[stop]!.newLine === null) stop++;
    const hunk = rows.slice(i, stop);
    const text = hunk.map((r) => r.text).join('\n');
    const found = find(text, path);

    let offset = 0;
    const at = hunk.map((r) => {
      if (r.newLine !== null) line = r.newLine;
      const spot = { from: offset, to: offset + r.text.length, mark: r.mark, line };
      offset = spot.to + 1;
      if (r.newLine === null && r.mark !== '-' && r.mark !== '\\') line++;
      return spot;
    });
    for (const f of found.filter((x) => x.report)) {
      const touched = at.filter((r) => r.from < f.end && r.to > f.start);
      const mine = touched.filter((r) => r.mark === '+');
      if (mine.length) added.push({ what: f.what, known: f.known, line: mine[0]!.line, endLine: mine.at(-1)!.line });
      else older = true;
    }
    const cleaned = replace(text, found).split('\n');
    hunk.forEach((r, n) => out.push(r.mark + cleaned[n]!));
    i = stop;
  }
  return { patch: out.join('\n'), added, older };
}
