/**
 * Reads the `patch` text GitHub returns for each changed file (unified diff hunks)
 * and works out which lines of the NEW file appear in the diff. Inline review
 * comments can only be placed on those lines, and a multi-line comment must stay
 * inside one hunk.
 */

export interface DiffLine {
  /** Line number in the new file. */
  line: number;
  text: string;
  /** true = added by this PR, false = unchanged context line. */
  added: boolean;
  /** Which hunk the line belongs to (0-based). */
  hunk: number;
}

export interface ParsedPatch {
  /** New-file lines that GitHub accepts comments on, keyed by line number. */
  lines: Map<number, DiffLine>;
  addedCount: number;
}

const HUNK_HEADER = /^@@ -\d+(?:,\d+)? \+(\d+)(?:,\d+)? @@/;

export function parsePatch(patch: string | null | undefined): ParsedPatch {
  const lines = new Map<number, DiffLine>();
  let addedCount = 0;
  if (!patch) return { lines, addedCount };

  let hunk = -1;
  let newLine = 0;
  for (const raw of patch.split('\n')) {
    const header = HUNK_HEADER.exec(raw);
    if (header) {
      hunk += 1;
      newLine = Number(header[1]);
      continue;
    }
    if (hunk < 0 || raw.startsWith('\\')) continue; // "\ No newline at end of file"
    const mark = raw[0];
    const text = raw.slice(1).replace(/\r$/, '');
    if (mark === '+') {
      lines.set(newLine, { line: newLine, text, added: true, hunk });
      addedCount += 1;
      newLine += 1;
    } else if (mark === ' ' || raw === '') {
      lines.set(newLine, { line: newLine, text, added: false, hunk });
      newLine += 1;
    }
    // '-' lines exist only in the old file: no new-file line number.
  }
  return { lines, addedCount };
}

/**
 * New-file lines a patch touched: every added line, plus the lines on both sides of
 * a deletion, because removing a check breaks the code around it.
 */
export function touchedLines(patch: string): Set<number> {
  const touched = new Set<number>();
  let newLine = 0;
  let inHunk = false;
  for (const raw of patch.split('\n')) {
    const header = HUNK_HEADER.exec(raw);
    if (header) {
      inHunk = true;
      newLine = Number(header[1]);
      continue;
    }
    if (!inHunk || raw.startsWith('\\')) continue;
    if (raw[0] === '-') {
      if (newLine > 1) touched.add(newLine - 1);
      touched.add(newLine);
    } else {
      if (raw[0] === '+') touched.add(newLine);
      newLine += 1;
    }
  }
  return touched;
}

/**
 * The patch rewritten for the AI: new-file line numbers in front of every line the
 * model may comment on, `+` for added lines, removed lines shown without a number.
 */
export function numberPatch(patch: string | null | undefined): string {
  if (!patch) return '';
  const out: string[] = [];
  let newLine = 0;
  let inHunk = false;
  for (const raw of patch.split('\n')) {
    const header = HUNK_HEADER.exec(raw);
    if (header) {
      inHunk = true;
      newLine = Number(header[1]);
      out.push(raw);
      continue;
    }
    if (!inHunk || raw.startsWith('\\')) continue;
    const mark = raw[0];
    const text = raw.slice(1).replace(/\r$/, '');
    if (mark === '+') out.push(`${newLine++} + ${text}`);
    else if (mark === '-') out.push(`    - ${text}`);
    else out.push(`${newLine++}   ${text}`);
  }
  return out.join('\n');
}
