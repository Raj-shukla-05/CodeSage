import { closeSync, fstatSync, openSync, readSync } from 'node:fs';

const CHUNK = 64 * 1024;

/** The last part of a log file, at most 64 KB. For the command line tool, which exits right after. */
export function readTail(path: string): string {
  const fd = openSync(path, 'r');
  const { size } = fstatSync(fd);
  const length = Math.min(size, CHUNK);
  const buffer = Buffer.alloc(length);
  const bytesRead = readSync(fd, buffer, 0, length, size - length);
  closeSync(fd);
  return buffer.toString('utf8', 0, bytesRead);
}
