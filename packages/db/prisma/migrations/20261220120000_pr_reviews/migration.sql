-- Pull request reviews are stored as reviews with source = 'github_pr'.
ALTER TABLE "review" ADD COLUMN "source" TEXT NOT NULL DEFAULT 'paste';
ALTER TABLE "review" ADD COLUMN "externalId" TEXT;
ALTER TABLE "review" ADD COLUMN "repoFullName" TEXT;
ALTER TABLE "review" ADD COLUMN "prNumber" INTEGER;
ALTER TABLE "review" ADD COLUMN "prTitle" TEXT;
ALTER TABLE "review" ADD COLUMN "headSha" TEXT;
ALTER TABLE "review" ADD COLUMN "githubUrl" TEXT;

CREATE UNIQUE INDEX "review_externalId_key" ON "review"("externalId");
