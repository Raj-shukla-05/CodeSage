import type { PrFinding } from '@codesage/ai';

/** One hit of a linter rule in a file. */
export interface LintHit {
  rule: string;
  line: number;
  endLine: number;
  /** The name the rule is about, when there is one. */
  name?: string;
}

/** Type stubs (.pyi) never run, so nothing in them can break. */
export const canLint = (path: string) => /\.py$/.test(path) || isJs(path);
export const isJs = (path: string) => /\.(?:[cm]?[jt]s|[jt]sx)$/.test(path) && !/\.d\.[cm]?ts$/.test(path);

export interface LintRule extends Pick<PrFinding, 'severity' | 'category' | 'explanation'> {
  title: (name: string) => string;
  /** What an AI says when it means the same problem. */
  says: RegExp;
  /** Report a name once per file, at its first use. */
  once?: boolean;
}

/** Fixed commands are fine, see linters.ts. */
export const command: LintRule = {
  severity: 'high',
  category: 'security',
  title: () => 'A shell runs a command that is put together from variables',
  explanation: 'If any part of it can come from a user, they can run their own commands on this machine. Pass the program and its arguments as a list, without a shell.',
  says: /inject|shell|command/i,
};
export const dynamicCode: LintRule = {
  severity: 'medium',
  category: 'security',
  title: () => 'Text is run as code',
  explanation: 'Whoever controls the text can do anything this program can do. Read the value with a parser instead, for example `ast.literal_eval` or `json`.',
  says: /\b(?:eval|exec)|inject|arbitrary|code execution/i,
};
const certificates: LintRule = {
  severity: 'high',
  category: 'security',
  title: () => 'The certificate check is switched off',
  explanation: 'Anyone between this program and the server can read and change the traffic. Leave the check on; for a certificate of your own, add it to the trusted ones.',
  says: /certificate|verif|\b(?:tls|ssl|https)\b|man[- ]in[- ]the[- ]middle|mitm/i,
};
const unsafeLoad: LintRule = {
  severity: 'medium',
  category: 'security',
  title: () => 'Loading this data can run code hidden in it',
  explanation: 'That is only safe when nobody else can write the data. Use `yaml.safe_load` instead.',
  says: /yaml|deseriali|arbitrary|unsafe/i,
};

const dependency: LintRule = {
  severity: 'medium',
  category: 'bug',
  title: (name) => `\`${name}\` is missing from the dependency list`,
  explanation: 'When it changes, React keeps using the old value here. Add it to the list, or mark the line for ESLint if this is on purpose.',
  says: /dependenc|stale|recalculat|recomput|useMemo|useCallback|useEffect/i,
};

/**
 * The few rules we trust: real bugs only, never style. A rule that is noisy on
 * real code does not belong here (measured before adding, see ADR 0020).
 */
export const LINT_RULES: Record<string, LintRule> = {
  F821: {
    severity: 'high',
    category: 'bug',
    title: (name) => `\`${name}\` is used but never imported or defined`,
    explanation: 'Python stops with a NameError when it gets here. The whole file was checked, not only the lines of this pull request.',
    says: /import|not defined|undefined|undeclared|nameerror|missing/i,
    once: true,
  },
  S602: command,
  S605: command,
  S307: dynamicCode,
  S102: dynamicCode,
  S501: certificates,
  S323: certificates,
  S506: unsafeLoad,
  'js-command': { ...command, explanation: 'If any part of it can come from a user, they can run their own commands on this machine. Use `execFile` or `spawn` with a list of arguments, without a shell.' },
  'js-eval': { ...dynamicCode, explanation: 'Whoever controls the text can do anything this program can do. Read the value with a parser instead, for example `JSON.parse`.' },
  'js-certificate': certificates,
  'react-hooks/rules-of-hooks': {
    severity: 'high',
    category: 'bug',
    title: (name) => `\`${name}\` is not called on every render`,
    explanation: 'React tells hooks apart by the order they are called in. When one is skipped, or called in a loop, the others get the wrong state or the page crashes. Call it at the top of the component, before any `return`.',
    says: /\bhooks?\b|conditional/i,
  },
  // Effects are often written this way on purpose; a saved value or function that is out of date never is.
  'react-hooks/exhaustive-deps': dependency,
  'js-old-value': { ...dependency, severity: 'high' },
};
