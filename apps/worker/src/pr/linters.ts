import { PositionEncoding, Workspace } from '@astral-sh/ruff-wasm-nodejs';
import { command, dynamicCode, LINT_RULES, type LintHit } from './lintRules';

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

/** Every hit in one file. Only reads the text, never runs it. Throws when the file can't be read as code. */
export function lintText(_path: string, text: string): LintHit[] {
  return lintPython(text);
}
