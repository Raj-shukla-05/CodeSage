import { cleanText, HIDDEN, secretTitle } from '@codesage/github';

/** Found before the AI runs; the worker adds what the AI finds. */
export interface SecretIssue {
  type: 'security';
  severity: 'critical' | 'high';
  line: number;
  endLine: number;
  description: string;
  recommendation: string;
}

/** What may be saved of pasted code: the code without its secrets, and what was found in it. Pure. */
export function preparePastedCode(code: string): { originalCode: string; detectedIssues: SecretIssue[]; notes: string[] } {
  const { text, secrets, hidden } = cleanText(code);
  const issues = secrets.map((s): SecretIssue => ({
    type: 'security',
    severity: s.known ? 'critical' : 'high',
    line: s.line,
    endLine: s.endLine,
    description: `${secretTitle(s)}. Anyone who can read this code can use it.`,
    recommendation: 'Read it from an environment variable or a secret store. If it is real and this code was ever shared or committed, replace it where it was issued: deleting the line is not enough.',
  }));
  issues.sort((a, b) => Number(a.severity === 'high') - Number(b.severity === 'high') || a.line - b.line);
  const were = hidden === 1 ? '1 password or key was' : `${hidden} passwords or keys were`;
  return {
    originalCode: text,
    detectedIssues: issues,
    notes: hidden ? [`${were} hidden before this code was saved or sent to the AI. The code below shows ${HIDDEN} in their place. If the improved version does too, read the value from an environment variable there.`] : [],
  };
}
