import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { pathToFileURL } from 'node:url';
import { Worker } from 'node:worker_threads';

/**
 * Runs a file in a thread without our keys (env), so that code made to keep us busy can be
 * stopped and never holds up other reviews. The file posts one message: its answer.
 */
export const inThread = <T>(file: URL, what: string, workerData: unknown, timeoutMs: number): Promise<T> =>
  new Promise((resolve, reject) => {
    const tsx = pathToFileURL(createRequire(import.meta.url).resolve('tsx')).href;
    const thread = new Worker(file, { workerData, execArgv: ['--import', tsx], env: { TEMP: tmpdir(), TMP: tmpdir(), TMPDIR: tmpdir() }, resourceLimits: { maxOldGenerationSizeMb: 512 } });
    const timer = setTimeout(() => {
      reject(new Error(`${what} took too long`));
      void thread.terminate();
    }, timeoutMs);
    thread.once('message', resolve);
    thread.once('error', reject);
    thread.once('exit', (code) => {
      clearTimeout(timer);
      reject(new Error(`${what} stopped (${code})`)); // no effect once there is an answer
    });
  });
