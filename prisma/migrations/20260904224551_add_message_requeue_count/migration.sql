-- AlterTable
ALTER TABLE "Message" ADD COLUMN     "requeueCount" INTEGER NOT NULL DEFAULT 0;
