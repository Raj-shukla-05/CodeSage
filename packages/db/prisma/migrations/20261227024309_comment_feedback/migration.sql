-- CreateTable
CREATE TABLE "review_comment_feedback" (
    "commentId" BIGINT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "repositoryId" INTEGER NOT NULL,
    "prNumber" INTEGER NOT NULL,
    "category" TEXT NOT NULL,
    "severity" TEXT NOT NULL,
    "up" INTEGER NOT NULL DEFAULT 0,
    "down" INTEGER NOT NULL DEFAULT 0,
    "postedAt" TIMESTAMP(3) NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "review_comment_feedback_pkey" PRIMARY KEY ("commentId")
);

-- CreateIndex
CREATE INDEX "review_comment_feedback_organizationId_postedAt_idx" ON "review_comment_feedback"("organizationId", "postedAt");

-- AddForeignKey
ALTER TABLE "review_comment_feedback" ADD CONSTRAINT "review_comment_feedback_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
