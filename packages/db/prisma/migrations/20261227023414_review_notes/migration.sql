-- AlterTable
ALTER TABLE "review" ADD COLUMN     "notes" TEXT[] DEFAULT ARRAY[]::TEXT[];
