-- AlterEnum
ALTER TYPE "CampaignState" ADD VALUE 'paused';

-- AlterTable
ALTER TABLE "Campaign" ADD COLUMN     "pausedReason" TEXT;

-- AlterTable
ALTER TABLE "MessageEvent" ADD COLUMN     "automated" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "Organization" ADD COLUMN     "postalAddress" TEXT;
