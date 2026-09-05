-- CreateEnum
CREATE TYPE "AutomationState" AS ENUM ('draft', 'active', 'paused', 'archived');

-- CreateEnum
CREATE TYPE "TriggerType" AS ENUM ('event', 'list_subscribed');

-- CreateEnum
CREATE TYPE "Reentry" AS ENUM ('once', 'always');

-- CreateEnum
CREATE TYPE "RunState" AS ENUM ('running', 'completed', 'stopped', 'failed');

-- AlterTable
ALTER TABLE "Message" ADD COLUMN     "automationRunId" TEXT;

-- CreateTable
CREATE TABLE "Event" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "contactId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "properties" JSONB NOT NULL DEFAULT '{}',
    "idempotencyKey" TEXT,
    "occurredAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Event_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Automation" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "state" "AutomationState" NOT NULL DEFAULT 'draft',
    "triggerType" "TriggerType" NOT NULL,
    "triggerEvent" TEXT,
    "triggerListId" TEXT,
    "steps" JSONB NOT NULL,
    "reentry" "Reentry" NOT NULL DEFAULT 'once',
    "createdById" TEXT NOT NULL,
    "activatedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Automation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AutomationRun" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "automationId" TEXT NOT NULL,
    "contactId" TEXT NOT NULL,
    "eventId" TEXT,
    "sequence" INTEGER NOT NULL DEFAULT 0,
    "stepsSnapshot" JSONB NOT NULL,
    "stepIndex" INTEGER NOT NULL DEFAULT 0,
    "state" "RunState" NOT NULL DEFAULT 'running',
    "stopReason" TEXT,
    "error" TEXT,
    "nextAt" TIMESTAMP(3),
    "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "finishedAt" TIMESTAMP(3),
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AutomationRun_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Event_organizationId_name_occurredAt_idx" ON "Event"("organizationId", "name", "occurredAt" DESC);

-- CreateIndex
CREATE INDEX "Event_organizationId_occurredAt_idx" ON "Event"("organizationId", "occurredAt" DESC);

-- CreateIndex
CREATE INDEX "Event_contactId_occurredAt_idx" ON "Event"("contactId", "occurredAt" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "Event_organizationId_idempotencyKey_key" ON "Event"("organizationId", "idempotencyKey");

-- CreateIndex
CREATE INDEX "Automation_organizationId_state_idx" ON "Automation"("organizationId", "state");

-- CreateIndex
CREATE INDEX "Automation_organizationId_triggerEvent_state_idx" ON "Automation"("organizationId", "triggerEvent", "state");

-- CreateIndex
CREATE INDEX "Automation_triggerListId_state_idx" ON "Automation"("triggerListId", "state");

-- CreateIndex
CREATE INDEX "AutomationRun_automationId_state_idx" ON "AutomationRun"("automationId", "state");

-- CreateIndex
CREATE INDEX "AutomationRun_contactId_startedAt_idx" ON "AutomationRun"("contactId", "startedAt" DESC);

-- CreateIndex
CREATE INDEX "AutomationRun_organizationId_state_nextAt_idx" ON "AutomationRun"("organizationId", "state", "nextAt");

-- CreateIndex
CREATE UNIQUE INDEX "AutomationRun_automationId_contactId_sequence_key" ON "AutomationRun"("automationId", "contactId", "sequence");

-- CreateIndex
CREATE INDEX "Message_automationRunId_idx" ON "Message"("automationRunId");

-- AddForeignKey
ALTER TABLE "Message" ADD CONSTRAINT "Message_automationRunId_fkey" FOREIGN KEY ("automationRunId") REFERENCES "AutomationRun"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Event" ADD CONSTRAINT "Event_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Event" ADD CONSTRAINT "Event_contactId_fkey" FOREIGN KEY ("contactId") REFERENCES "Contact"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Automation" ADD CONSTRAINT "Automation_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Automation" ADD CONSTRAINT "Automation_triggerListId_fkey" FOREIGN KEY ("triggerListId") REFERENCES "List"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Automation" ADD CONSTRAINT "Automation_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AutomationRun" ADD CONSTRAINT "AutomationRun_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AutomationRun" ADD CONSTRAINT "AutomationRun_automationId_fkey" FOREIGN KEY ("automationId") REFERENCES "Automation"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AutomationRun" ADD CONSTRAINT "AutomationRun_contactId_fkey" FOREIGN KEY ("contactId") REFERENCES "Contact"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AutomationRun" ADD CONSTRAINT "AutomationRun_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "Event"("id") ON DELETE SET NULL ON UPDATE CASCADE;
