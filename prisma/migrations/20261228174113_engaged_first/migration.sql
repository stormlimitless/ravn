-- AlterTable
ALTER TABLE "Campaign" ADD COLUMN     "engagedFirst" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "restReleasedAt" TIMESTAMP(3);
