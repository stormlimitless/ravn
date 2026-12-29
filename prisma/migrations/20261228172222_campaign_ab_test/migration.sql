-- CreateEnum
CREATE TYPE "TestMetric" AS ENUM ('opens', 'clicks');

-- AlterTable
ALTER TABLE "Campaign" ADD COLUMN     "testEndsAt" TIMESTAMP(3),
ADD COLUMN     "testHours" INTEGER NOT NULL DEFAULT 4,
ADD COLUMN     "testMetric" "TestMetric" NOT NULL DEFAULT 'opens',
ADD COLUMN     "testPercent" INTEGER,
ADD COLUMN     "testSubjects" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN     "testWinner" INTEGER;

-- AlterTable
ALTER TABLE "CampaignRecipient" ADD COLUMN     "variant" INTEGER NOT NULL DEFAULT 0;
