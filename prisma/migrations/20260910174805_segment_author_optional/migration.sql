-- DropForeignKey
ALTER TABLE "Segment" DROP CONSTRAINT "Segment_createdById_fkey";

-- AlterTable
ALTER TABLE "Segment" ALTER COLUMN "createdById" DROP NOT NULL;

-- AddForeignKey
ALTER TABLE "Segment" ADD CONSTRAINT "Segment_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
