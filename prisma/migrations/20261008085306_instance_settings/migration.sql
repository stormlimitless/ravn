-- CreateTable
CREATE TABLE "InstanceSettings" (
    "id" TEXT NOT NULL DEFAULT 'instance',
    "signupEnabled" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "InstanceSettings_pkey" PRIMARY KEY ("id")
);
