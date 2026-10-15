-- DropForeignKey
ALTER TABLE "FormSubmission" DROP CONSTRAINT "FormSubmission_organizationId_fkey";

-- DropForeignKey
ALTER TABLE "SurveyResponse" DROP CONSTRAINT "SurveyResponse_organizationId_fkey";

-- DropIndex
DROP INDEX "Form_organizationId_slug_key";

-- DropIndex
DROP INDEX "Survey_organizationId_slug_key";

-- AlterTable
ALTER TABLE "FormSubmission" DROP COLUMN "organizationId";

-- AlterTable
ALTER TABLE "SurveyResponse" DROP COLUMN "organizationId";

-- CreateIndex
CREATE UNIQUE INDEX "Form_slug_key" ON "Form"("slug");

-- CreateIndex
CREATE UNIQUE INDEX "Survey_slug_key" ON "Survey"("slug");

