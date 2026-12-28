-- AlterEnum
ALTER TYPE "MembershipStatus" ADD VALUE 'pending';

-- AlterTable
ALTER TABLE "List" ADD COLUMN     "doubleOptIn" BOOLEAN NOT NULL DEFAULT false;
