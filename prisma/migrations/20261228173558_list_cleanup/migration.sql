-- AlterEnum
ALTER TYPE "ContactStatus" ADD VALUE 'inactive';

-- AlterTable
ALTER TABLE "Contact" ADD COLUMN     "checkInSentAt" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "Organization" ADD COLUMN     "sunsetAfter" INTEGER;
