import { parentPort, workerData } from 'node:worker_threads';
import { lintText } from './linters';
import type { LintHit } from './lintRules';

// Runs inside a thread of its own, see lintFiles in lint.ts.
const results = (workerData as { path: string; text: string }[]).map(({ path, text }): LintHit[] | null => {
  try {
    return lintText(path, text);
  } catch {
    return null;
  }
});
parentPort!.postMessage(results);
