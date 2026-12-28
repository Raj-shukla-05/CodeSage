import { z } from 'zod';
import type { Package } from './packages';

/** A known security hole, as far as we need it. */
export interface Advisory {
  id: string;
  aliases: string[];
  summary: string;
  severity: 'critical' | 'high' | 'medium' | 'low' | null;
  /** Version ranges with the hole, for one package each. */
  affected: { name: string; events: { introduced?: string; fixed?: string }[] }[];
}

/** One list per package, in the same order. */
export type FindAdvisories = (packages: Package[]) => Promise<Advisory[][]>;

const API = 'https://api.osv.dev/v1';
const PER_REQUEST = 1000;
/** Details are one request each. */
const MAX_DETAILS = 300;
const AT_ONCE = 10;

const batchSchema = z.object({ results: z.array(z.object({ vulns: z.array(z.object({ id: z.string() })).nullish(), next_page_token: z.string().nullish() })) });
const detailSchema = z.object({
  id: z.string(),
  summary: z.string().nullish(),
  aliases: z.array(z.string()).nullish(),
  withdrawn: z.string().nullish(),
  database_specific: z.object({ severity: z.unknown() }).passthrough().nullish(),
  affected: z
    .array(
      z.object({
        package: z.object({ name: z.string() }).passthrough().nullish(),
        ranges: z.array(z.object({ type: z.string(), events: z.array(z.object({ introduced: z.string().optional(), fixed: z.string().optional() }).passthrough()) }).passthrough()).nullish(),
      }).passthrough(),
    )
    .nullish(),
});

const LEVELS: Record<string, Advisory['severity']> = { CRITICAL: 'critical', HIGH: 'high', MODERATE: 'medium', MEDIUM: 'medium', LOW: 'low' };

/** Asks OSV.dev, a free public database. It gets package names and versions, nothing else. */
export function createOsv(doFetch: typeof fetch = fetch, { retryDelayMs = 1000 } = {}): FindAdvisories {
  async function request(path: string, body?: unknown): Promise<unknown> {
    for (let attempt = 1; ; attempt++) {
      try {
        const res = await doFetch(`${API}${path}`, {
          ...(body ? { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) } : {}),
          signal: AbortSignal.timeout(15_000),
        });
        if (!res.ok) throw new Error(`OSV answered ${res.status}`);
        return await res.json();
      } catch (err) {
        if (attempt >= 2) throw err;
        await new Promise((r) => setTimeout(r, retryDelayMs));
      }
    }
  }

  async function advisory(id: string): Promise<Advisory | null> {
    // Without its details a hole is still a hole.
    const unknown: Advisory = { id, aliases: [], summary: '', severity: null, affected: [] };
    try {
      const d = detailSchema.parse(await request(`/vulns/${encodeURIComponent(id)}`));
      if (d.withdrawn) return null;
      return {
        id,
        aliases: d.aliases ?? [],
        summary: d.summary ?? '',
        severity: LEVELS[String(d.database_specific?.severity).toUpperCase()] ?? null,
        affected: (d.affected ?? []).flatMap((a) => (a.package ? [{ name: a.package.name, events: (a.ranges ?? []).filter((r) => r.type !== 'GIT').flatMap((r) => r.events) }] : [])),
      };
    } catch {
      return unknown;
    }
  }

  return async (packages) => {
    const ids: Set<string>[] = packages.map(() => new Set());
    for (let from = 0; from < packages.length; from += PER_REQUEST) {
      let open = packages.slice(from, from + PER_REQUEST).map((p, i) => ({ at: from + i, query: { package: { name: p.name, ecosystem: p.ecosystem }, version: p.version } as Record<string, unknown> }));
      // Long lists come in pages; a page limit so a broken answer can't keep us here.
      for (let page = 0; open.length && page < 10; page++) {
        const { results } = batchSchema.parse(await request('/querybatch', { queries: open.map((o) => o.query) }));
        if (results.length !== open.length) throw new Error('OSV answered for a different number of packages');
        results.forEach((r, i) => r.vulns?.forEach((v) => ids[open[i]!.at]!.add(v.id)));
        open = open.flatMap((o, i) => (results[i]!.next_page_token ? [{ ...o, query: { ...o.query, page_token: results[i]!.next_page_token } }] : []));
      }
    }

    const unique = [...new Set(ids.flatMap((s) => [...s]))];
    const details = new Map<string, Advisory | null>();
    for (let i = 0; i < Math.min(unique.length, MAX_DETAILS); i += AT_ONCE) {
      const some = unique.slice(i, Math.min(i + AT_ONCE, MAX_DETAILS));
      (await Promise.all(some.map(advisory))).forEach((a, n) => details.set(some[n]!, a));
    }
    return ids.map((s) => [...s].flatMap((id) => (details.has(id) ? (details.get(id) ?? []) : { id, aliases: [], summary: '', severity: null, affected: [] })));
  };
}
