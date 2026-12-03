import { MAX_CODE_LENGTH } from './schema';

/**
 * Strips null bytes and non-printable control characters (keeps \n, \r, \t)
 * and enforces the maximum length.
 */
export function sanitizeCode(code: unknown, maxLength = MAX_CODE_LENGTH): string {
  if (typeof code !== 'string' || !code) return '';
  // eslint-disable-next-line no-control-regex
  const cleaned = code.replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F-\x9F]/g, '');
  return cleaned.length > maxLength ? cleaned.slice(0, maxLength) : cleaned;
}
