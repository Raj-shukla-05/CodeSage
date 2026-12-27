import type { ReviewOutput } from './schema';

/** Result of a plain-code check on an AI answer (no second model involved). */
export interface Verdict {
  /** Why the answer is poor, or null when it's fine. */
  problem: string | null;
  /** Compares two poor answers: higher is better. */
  score: number;
}

/** A comment that stands in for code the model left out: "// ... rest of the code". */
const PLACEHOLDER =
  /^\s*(?:\/\/|#|--|\/\*|<!--|\*)\s*(?:\.{3}|\u2026)?\s*\(?(?:the\s+)?(?:rest|remainder|remaining|existing|other|previous)\s+(?:of\s+)?(?:the\s+|your\s+)?(?:\w+\s+)?(?:code|file|functions?|methods?|implementation|logic)\b(?:\s+(?:here|unchanged|goes here|stays the same|remains the same|remains unchanged|as before))?[\s.\u2026)]*(?:\*\/|-->)?\s*$/im;

/** Checks a pasted-code review. Zero issues is a valid answer, not a poor one. */
export function checkReview(review: ReviewOutput, code: string): Verdict {
  const problems: string[] = [];
  if (!review.improvedCode.trim()) problems.push('improved code is empty');
  else if (PLACEHOLDER.test(review.improvedCode) && !PLACEHOLDER.test(code)) problems.push('improved code has placeholders');
  const lines = code.split('\n').length;
  const outside = review.detectedIssues.filter((i) => i.line !== null && (i.line < 1 || i.line > lines)).length;
  if (outside) problems.push(`${outside} issue(s) on lines that do not exist`);
  return { problem: problems.join('; ') || null, score: -problems.length };
}
