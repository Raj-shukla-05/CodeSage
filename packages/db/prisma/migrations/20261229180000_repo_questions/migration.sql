-- CreateTable
CREATE TABLE "repo_question" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "repositoryId" INTEGER NOT NULL,
    "question" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'queued',
    "step" TEXT,
    "answer" TEXT,
    "sources" JSONB,
    "commit" TEXT,
    "error" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "finishedAt" TIMESTAMP(3),

    CONSTRAINT "repo_question_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "repo_question_userId_repositoryId_createdAt_idx" ON "repo_question"("userId", "repositoryId", "createdAt");

-- CreateIndex
CREATE INDEX "repo_question_organizationId_idx" ON "repo_question"("organizationId");

-- CreateIndex
CREATE INDEX "repo_question_repositoryId_idx" ON "repo_question"("repositoryId");

-- AddForeignKey
ALTER TABLE "repo_question" ADD CONSTRAINT "repo_question_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "repo_question" ADD CONSTRAINT "repo_question_userId_fkey" FOREIGN KEY ("userId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "repo_question" ADD CONSTRAINT "repo_question_repositoryId_fkey" FOREIGN KEY ("repositoryId") REFERENCES "github_repository"("id") ON DELETE CASCADE ON UPDATE CASCADE;
