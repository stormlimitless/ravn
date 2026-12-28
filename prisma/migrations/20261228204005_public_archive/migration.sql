-- AlterTable
ALTER TABLE "Campaign" ADD COLUMN     "hideFromArchive" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "Organization" ADD COLUMN     "archiveEnabled" BOOLEAN NOT NULL DEFAULT false;
