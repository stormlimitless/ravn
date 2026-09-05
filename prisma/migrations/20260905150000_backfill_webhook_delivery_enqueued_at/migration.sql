-- Every row written before enqueuedAt existed was enqueued by the code path that always enqueued straight
-- after the insert, so a null here means "unknown", not "never enqueued". Left null, resumeStuckDeliveries
-- would re-enqueue the whole pending backlog once at deploy and send each of those deliveries twice.
UPDATE "WebhookDelivery" SET "enqueuedAt" = "createdAt" WHERE "enqueuedAt" IS NULL;
