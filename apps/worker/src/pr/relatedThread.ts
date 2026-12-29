import { parentPort, workerData } from 'node:worker_threads';
import { readArchive } from '../code/archive';
import { findRelatedCode } from '../code/related';
import { isGenerated } from './files';
import type { AnalyseInput } from './related';
import { ignoreMatcher } from './repoConfig';

// Runs inside a thread of its own, see analyseArchive in related.ts.
const { archive, changed, changedPaths, ignore } = workerData as AnalyseInput;
const isIgnored = ignoreMatcher(ignore);
const files = readArchive(archive, { skip: (path) => isGenerated(path) || isIgnored(path) });
parentPort!.postMessage(await findRelatedCode(files, changed, { changedPaths }));
