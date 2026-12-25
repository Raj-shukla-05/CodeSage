-- Per-repository choice: hold finished PR reviews as a preview, or post them straight away.
-- Every repository starts on 'preview', including ones already connected.
ALTER TABLE "github_repository" ADD COLUMN "reviewMode" TEXT NOT NULL DEFAULT 'preview';

ALTER TABLE "review" ADD COLUMN "publishState" TEXT;
ALTER TABLE "review" ADD COLUMN "publishClaimedAt" TIMESTAMP(3);
ALTER TABLE "review" ADD COLUMN "githubDraft" JSONB;
