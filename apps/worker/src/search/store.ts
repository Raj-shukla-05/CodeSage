import type { PrismaClient } from '@codesage/db';
import type { Piece } from './pieces';
import { splitWords } from './words';

export interface Hit {
  id: string;
  path: string;
  startLine: number;
  endLine: number;
  name: string;
  text: string;
}

/** Everything that knows how the index is stored. Another database would replace this file (ADR 0022). */
export interface IndexStore {
  start: (repositoryId: number) => Promise<void>;
  current: (repositoryId: number) => Promise<{ commit: string | null; model: string | null } | null>;
  /** Swaps the old version for the new one in one go, keeping embeddings of unchanged pieces. False when the repository was disconnected meanwhile. */
  replace: (repositoryId: number, commit: string, model: string, pieces: Piece[]) => Promise<boolean>;
  fail: (repositoryId: number, note: string) => Promise<void>;
  ready: (repositoryId: number) => Promise<void>;
  remove: (repositoryId: number) => Promise<void>;
  withoutEmbedding: (repositoryId: number, limit: number) => Promise<{ hash: string; path: string; name: string; text: string }[]>;
  saveEmbeddings: (repositoryId: number, embeddings: { hash: string; embedding: number[] }[]) => Promise<void>;
  /** Best first. Every search is inside one repository. */
  byWords: (repositoryId: number, question: string, limit: number) => Promise<Hit[]>;
  byMeaning: (repositoryId: number, embedding: number[], limit: number) => Promise<Hit[]>;
  /** Where an exact name is written, its definition first. */
  byName: (repositoryId: number, name: string, limit: number) => Promise<Hit[]>;
  /** All pieces of a file, given by its path or the end of it. */
  ofFile: (repositoryId: number, path: string) => Promise<Hit[]>;
}

const MAX_WORDS = 24;
const vector = (v: number[]) => `[${v.join(',')}]`;

export function createIndexStore(db: PrismaClient): IndexStore {
  return {
    async start(repositoryId) {
      await db.codeIndex.upsert({ where: { repositoryId }, create: { repositoryId }, update: { status: 'building', note: null } });
    },
    current: (repositoryId) => db.codeIndex.findUnique({ where: { repositoryId }, select: { commit: true, model: true } }),

    replace: (repositoryId, commit, model, pieces) =>
      db.$transaction(
        async (tx) => {
          const [index] = await tx.$queryRaw<{ model: string | null }[]>`SELECT "model" FROM "code_index" WHERE "repositoryId" = ${repositoryId} FOR UPDATE`;
          if (!index) return false;
          const rows = JSON.stringify(pieces.map((p) => ({ ...p, title: splitWords(`${p.path} ${p.name}`), body: splitWords(p.text) })));
          await tx.$executeRaw`
            WITH old AS (DELETE FROM "code_chunk" WHERE "repositoryId" = ${repositoryId} RETURNING "hash", "embedding"),
            known AS (SELECT DISTINCT ON ("hash") "hash", "embedding" FROM old WHERE "embedding" IS NOT NULL AND ${index.model === model})
            INSERT INTO "code_chunk" ("repositoryId", "path", "startLine", "endLine", "name", "text", "hash", "terms", "embedding")
            SELECT ${repositoryId}, p."path", p."startLine", p."endLine", p."name", p."text", p."hash",
              setweight(to_tsvector('english', p."title"), 'A') || setweight(to_tsvector('english', p."body"), 'D'), known."embedding"
            FROM jsonb_to_recordset(${rows}::jsonb) AS p("path" text, "startLine" int, "endLine" int, "name" text, "text" text, "hash" text, "title" text, "body" text)
            LEFT JOIN known ON known."hash" = p."hash"`;
          await tx.codeIndex.update({ where: { repositoryId }, data: { commit, model, status: 'ready', note: null, builtAt: new Date() } });
          return true;
        },
        { timeout: 60_000 },
      ),

    // updateMany and deleteMany: the repository may be gone by now, which is fine.
    async fail(repositoryId, note) {
      await db.codeIndex.updateMany({ where: { repositoryId }, data: { status: 'failed', note } });
    },
    async ready(repositoryId) {
      await db.codeIndex.updateMany({ where: { repositoryId }, data: { status: 'ready', note: null } });
    },
    async remove(repositoryId) {
      await db.codeIndex.deleteMany({ where: { repositoryId } });
    },

    withoutEmbedding: (repositoryId, limit) =>
      db.$queryRaw`SELECT DISTINCT ON ("hash") "hash", "path", "name", "text" FROM "code_chunk" WHERE "repositoryId" = ${repositoryId} AND "embedding" IS NULL ORDER BY "hash" LIMIT ${limit}`,
    async saveEmbeddings(repositoryId, embeddings) {
      const rows = JSON.stringify(embeddings.map((e) => ({ hash: e.hash, embedding: vector(e.embedding) })));
      await db.$executeRaw`
        UPDATE "code_chunk" c SET "embedding" = e."embedding"::halfvec(768)
        FROM jsonb_to_recordset(${rows}::jsonb) AS e("hash" text, "embedding" text)
        WHERE c."repositoryId" = ${repositoryId} AND c."hash" = e."hash"`;
    },

    // Rare words count more, which Postgres' own ranking doesn't do.
    byWords: (repositoryId, question, limit) =>
      db.$queryRaw<Hit[]>`
        WITH words AS (SELECT unnest(tsvector_to_array(to_tsvector('english', ${splitWords(question)}))) AS word LIMIT ${MAX_WORDS}),
        pieces AS MATERIALIZED (SELECT "id", "terms" FROM "code_chunk" WHERE "repositoryId" = ${repositoryId}),
        matches AS (SELECT p."id", w.word, ts_rank('{0.3, 0.3, 0.3, 1}', p."terms", quote_literal(w.word)::tsquery, 1) AS rank FROM pieces p JOIN words w ON p."terms" @@ quote_literal(w.word)::tsquery),
        weights AS (SELECT word, ln(1 + (SELECT count(*) FROM pieces)::float8 / count(*)) AS weight FROM matches GROUP BY word),
        best AS (SELECT m."id", sum(m.rank * w.weight) AS score FROM matches m JOIN weights w USING (word) GROUP BY m."id" ORDER BY score DESC, m."id" LIMIT ${limit})
        SELECT c."id"::text, c."path", c."startLine", c."endLine", c."name", c."text" FROM best JOIN "code_chunk" c USING ("id") ORDER BY best.score DESC, c."id"`,
    byMeaning: (repositoryId, embedding, limit) =>
      db.$queryRaw<Hit[]>`
        SELECT "id"::text, "path", "startLine", "endLine", "name", "text" FROM "code_chunk"
        WHERE "repositoryId" = ${repositoryId} AND "embedding" IS NOT NULL
        ORDER BY "embedding" <=> ${vector(embedding)}::halfvec(768), "id" LIMIT ${limit}`,

    async byName(repositoryId, name, limit) {
      // Only names, so that it can never be a pattern of somebody's choice.
      const pattern = /^[\w$.-]{2,100}$/.test(name) ? name.replace(/[$.]/g, '\\$&') : null;
      if (!pattern) return [];
      return db.$queryRaw<Hit[]>`
        SELECT "id"::text, "path", "startLine", "endLine", "name", "text" FROM "code_chunk"
        WHERE "repositoryId" = ${repositoryId} AND "text" ~ ${`(^|[^\\w$])${pattern}($|[^\\w$])`}
        ORDER BY ("name" ~ ${`(^|[^\\w$])${pattern}($|[^\\w$])`}) DESC, "id" LIMIT ${limit}`;
    },
    async ofFile(repositoryId, path) {
      const wanted = path.replace(/^\.?\//, '');
      const rows = await db.$queryRaw<Hit[]>`
        SELECT "id"::text, "path", "startLine", "endLine", "name", "text" FROM "code_chunk"
        WHERE "repositoryId" = ${repositoryId} AND ("path" = ${wanted} OR right("path", ${wanted.length + 1}::int) = ${`/${wanted}`})
        ORDER BY ("path" = ${wanted}) DESC, length("path"), "path", "startLine" LIMIT 500`;
      return rows.filter((h) => h.path === rows[0]!.path);
    },
  };
}
