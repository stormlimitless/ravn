-- AlterTable
ALTER TABLE "SesEventRaw" ADD COLUMN     "snsMessageId" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "SesEventRaw_organizationId_snsMessageId_key" ON "SesEventRaw"("organizationId", "snsMessageId");
