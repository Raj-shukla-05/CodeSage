-- Search by meaning (pgvector, ADR 0022).
CREATE EXTENSION IF NOT EXISTS vector;

-- CreateTable
CREATE TABLE "code_index" (
    "repositoryId" INTEGER NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'building',
    "commit" TEXT,
    "model" TEXT,
    "note" TEXT,
    "builtAt" TIMESTAMP(3),
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "code_index_pkey" PRIMARY KEY ("repositoryId")
);

-- CreateTable
CREATE TABLE "code_chunk" (
    "id" BIGSERIAL NOT NULL,
    "repositoryId" INTEGER NOT NULL,
    "path" TEXT NOT NULL,
    "startLine" INTEGER NOT NULL,
    "endLine" INTEGER NOT NULL,
    "name" TEXT NOT NULL,
    "text" TEXT NOT NULL,
    "hash" TEXT NOT NULL,
    "terms" tsvector NOT NULL,
    "embedding" halfvec(768),

    CONSTRAINT "code_chunk_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "code_chunk_repositoryId_idx" ON "code_chunk"("repositoryId");

-- AddForeignKey
ALTER TABLE "code_index" ADD CONSTRAINT "code_index_repositoryId_fkey" FOREIGN KEY ("repositoryId") REFERENCES "github_repository"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "code_chunk" ADD CONSTRAINT "code_chunk_repositoryId_fkey" FOREIGN KEY ("repositoryId") REFERENCES "code_index"("repositoryId") ON DELETE CASCADE ON UPDATE CASCADE;
