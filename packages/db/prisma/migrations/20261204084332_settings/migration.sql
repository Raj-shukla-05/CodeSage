-- DropForeignKey
ALTER TABLE "review" DROP CONSTRAINT "review_userId_fkey";

-- AlterTable
ALTER TABLE "review" ALTER COLUMN "userId" DROP NOT NULL;

-- CreateTable
CREATE TABLE "review_settings" (
    "organizationId" TEXT NOT NULL,
    "strictness" TEXT NOT NULL DEFAULT 'balanced',
    "focusAreas" TEXT[] DEFAULT ARRAY['bug', 'security', 'performance', 'style', 'readability']::TEXT[],
    "defaultLanguage" TEXT,
    "customInstructions" TEXT NOT NULL DEFAULT '',
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "updatedById" TEXT,

    CONSTRAINT "review_settings_pkey" PRIMARY KEY ("organizationId")
);

-- AddForeignKey
ALTER TABLE "review_settings" ADD CONSTRAINT "review_settings_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "review" ADD CONSTRAINT "review_userId_fkey" FOREIGN KEY ("userId") REFERENCES "user"("id") ON DELETE SET NULL ON UPDATE CASCADE;
