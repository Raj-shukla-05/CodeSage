import { parentPort, workerData } from 'node:worker_threads';
import { readArchive } from '../code/archive';
import { ignoreMatcher } from '../pr/repoConfig';
import { isIndexed, isMarkdown, splitRepository, type SplitInput } from './pieces';

// Runs inside a thread of its own, see splitArchive in pieces.ts.
const { archive, ignore } = workerData as SplitInput;
const isIgnored = ignoreMatcher(ignore);
parentPort!.postMessage(await splitRepository(readArchive(archive, { skip: (path) => !isIndexed(path) || isIgnored(path), also: isMarkdown })));
