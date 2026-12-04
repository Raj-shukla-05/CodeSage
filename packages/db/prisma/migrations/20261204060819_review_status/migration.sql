-- AlterTable
ALTER TABLE "review" ADD COLUMN     "attempts" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "error" TEXT,
ADD COLUMN     "finishedAt" TIMESTAMP(3),
ADD COLUMN     "startedAt" TIMESTAMP(3),
ADD COLUMN     "status" TEXT NOT NULL DEFAULT 'done',
ALTER COLUMN "improvedCode" SET DEFAULT '',
ALTER COLUMN "explanation" SET DEFAULT '',
ALTER COLUMN "detectedIssues" SET DEFAULT '[]',
ALTER COLUMN "suggestions" SET DEFAULT ARRAY[]::TEXT[],
ALTER COLUMN "provider" SET DEFAULT '',
ALTER COLUMN "model" SET DEFAULT '';

-- CreateIndex
CREATE INDEX "review_status_idx" ON "review"("status");
