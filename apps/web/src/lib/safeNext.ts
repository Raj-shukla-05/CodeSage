/**
 * Returns the `?next=` path to go to after sign-in, or `fallback`.
 * Only same-site paths are allowed ("/app/review"), never "//evil.com" or
 * "https://evil.com", so the parameter can't be used as an open redirect.
 */
export function safeNext(search: string, fallback = '/app'): string {
  const next = new URLSearchParams(search).get('next');
  if (!next || !next.startsWith('/') || next.startsWith('//') || next.startsWith('/\\')) return fallback;
  return next;
}

/** Appends a query flag to a same-site path, e.g. withFlag('/app', 'verified') → '/app?verified=1'. */
export function withFlag(path: string, flag: string): string {
  return `${path}${path.includes('?') ? '&' : '?'}${flag}=1`;
}
