import * as tsParser from '@typescript-eslint/parser';
import { Linter } from 'eslint';
import reactHooks from 'eslint-plugin-react-hooks';
import { PositionEncoding, Workspace } from '@astral-sh/ruff-wasm-nodejs';
import { command, dynamicCode, isJs, LINT_RULES, type LintHit } from './lintRules';

/** Names that some tools put there before the file runs, and names of Python 2 in code that runs on both. */
const GIVEN = new Set(['_', 'ngettext', 'get_ipython', 'display', 'dbutils', 'spark', 'reveal_type', '__path__', 'unicode', 'basestring', 'raw_input', 'xrange', 'long']);
/** Files that create names while they run, or expect some to be missing. */
const MAKES_NAMES = /\b(?:globals|vars|locals)\(\)|\bexec\(|\bsys\.modules\b|\b_convert_\(|\bglobal_enum\b|\bNameError\b/;

/** Whether Ruff may be wrong about a name: it can't follow everything Python allows. */
function isUncertain(name: string, text: string, line: string, column: number): boolean {
  const before = line.slice(0, column - 1);
  return (
    GIVEN.has(name) ||
    MAKES_NAMES.test(text) ||
    // In quotes or a comment it is a type for tools, Python never looks it up.
    before.includes('#') || (before.match(/["']/g)?.length ?? 0) % 2 === 1 ||
    /#\s*type:\s*ignore/.test(line) ||
    // Deleted on purpose somewhere, which confuses Ruff about the functions that used it before.
    text.split('\n').some((l) => /^\s*del\s/.test(l) && l.split(/[\s,()]+/).includes(name))
  );
}

let ruff: Workspace | undefined;

function lintPython(text: string): LintHit[] {
  const lines = text.split('\n');
  // The newest Python, so that new built-in names are known.
  ruff ??= new Workspace({ 'target-version': 'py314', lint: { select: Object.keys(LINT_RULES).filter((r) => /^[A-Z]\d+$/.test(r)) } }, PositionEncoding.Utf16);
  const found = ruff.check(text) as { code: string | null; message: string; start_location: { row: number; column: number }; end_location: { row: number } }[];
  // After a syntax error the rest is guesswork.
  if (found.some((d) => !d.code || !LINT_RULES[d.code])) throw new Error('not valid Python');
  return found.flatMap((d) => {
    const rule = d.code!;
    if (rule === 'F821') {
      const name = /`([^`]+)`/.exec(d.message)?.[1];
      return name && !isUncertain(name, text, lines[d.start_location.row - 1] ?? '', d.start_location.column) ? [{ rule, name, line: d.start_location.row, endLine: d.end_location.row }] : [];
    }
    // Ruff's own words for a fixed command, without variables.
    if (LINT_RULES[rule] === command && d.message.includes('seems safe')) return [];
    // A fixed text can't be changed by anyone.
    if (LINT_RULES[rule] === dynamicCode && /^\w+\(\s*[rbu]?["']/i.test((lines[d.start_location.row - 1] ?? '').slice(d.start_location.column - 1))) return [];
    return [{ rule, line: d.start_location.row, endLine: d.end_location.row }];
  });
}

const VARIES = ':matches(TemplateLiteral[expressions.length>0], BinaryExpression[operator="+"]:has(Identifier))';
/** Our own patterns, by the rule they stand for. */
const PATTERNS = {
  'js-command': [`CallExpression[callee.name=/^exec(Sync)?$/] > ${VARIES}.arguments:first-child`, `CallExpression[callee.object.name=/^(child_process|childProcess|cp)$/][callee.property.name=/^exec(Sync)?$/] > ${VARIES}.arguments:first-child`],
  'js-eval': ['CallExpression[callee.name="eval"][arguments.0.type!="Literal"]', 'NewExpression[callee.name="Function"]'],
  'js-certificate': ['Property[key.name="rejectUnauthorized"][value.value=false]', 'AssignmentExpression[left.property.name="NODE_TLS_REJECT_UNAUTHORIZED"][right.value=/^0$/]'],
};
const linter = new Linter();
const config: Linter.Config = {
  files: ['**/*.{js,jsx,cjs,mjs,ts,tsx,cts,mts}'],
  languageOptions: { parser: tsParser, parserOptions: { ecmaFeatures: { jsx: true } } },
  linterOptions: { reportUnusedDisableDirectives: 'off' },
  plugins: { 'react-hooks': reactHooks as never },
  rules: {
    'no-restricted-syntax': ['error', ...Object.entries(PATTERNS).flatMap(([message, selectors]) => selectors.map((selector) => ({ selector, message })))],
    'react-hooks/rules-of-hooks': 'error',
    'react-hooks/exhaustive-deps': 'error',
  },
};

/** The settings of the repository itself are never used: they can contain code. */
function lintJs(path: string, text: string): LintHit[] {
  const messages = linter.verify(text, config, { filename: `file${/\.\w+$/.exec(path)![0]}` });
  if (messages.some((m) => m.fatal)) throw new Error('not valid JavaScript');
  return messages.flatMap((m): LintHit[] => {
    const at = { line: m.line, endLine: m.endLine ?? m.line };
    if (m.ruleId === 'no-restricted-syntax') return m.message === 'js-command' && !text.includes('child_process') ? [] : [{ rule: m.message, ...at }];
    // Only what is certain: not that a function is new on every render, or that a hook's name looks odd.
    const name =
      m.ruleId === 'react-hooks/exhaustive-deps' ? /has (?:a )?missing dependenc(?:y|ies): '([^']+)'/.exec(m.message)?.[1]
      : m.ruleId === 'react-hooks/rules-of-hooks' ? /^React Hook "([^"]+)" (?:is called conditionally|may be executed more than once)/.exec(m.message)?.[1]
      : undefined;
    return name ? [{ rule: /^React Hook use(?:Memo|Callback) has/.test(m.message) ? 'js-old-value' : m.ruleId!, name, ...at }] : [];
  });
}

/** Every hit in one file. Only reads the text, never runs it. Throws when the file can't be read as code. */
export function lintText(path: string, text: string): LintHit[] {
  return isJs(path) ? lintJs(path, text) : lintPython(text);
}
