ALTER TABLE "User" ADD COLUMN "recoveryInvalidatedAt" TIMESTAMP(3);
CREATE TABLE "RecoveryOutbox" (
  "id" TEXT PRIMARY KEY, "payload" TEXT NOT NULL, "status" TEXT NOT NULL DEFAULT 'pending',
  "leaseUntil" TIMESTAMP(3), "leaseId" TEXT, "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "expiresAt" TIMESTAMP(3) NOT NULL
);
CREATE INDEX "RecoveryOutbox_status_createdAt_idx" ON "RecoveryOutbox"("status", "createdAt");
CREATE INDEX "RecoveryOutbox_expiresAt_idx" ON "RecoveryOutbox"("expiresAt");
CREATE TABLE "RecoveryWorkerHeartbeat" ("id" TEXT PRIMARY KEY, "updatedAt" TIMESTAMP(3) NOT NULL);
CREATE TABLE "RecoveryGrant" (
  "tokenHash" TEXT PRIMARY KEY, "userId" TEXT NOT NULL, "expiresAt" TIMESTAMP(3) NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "RecoveryGrant_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "RecoveryGrant_userId_idx" ON "RecoveryGrant"("userId");
CREATE INDEX "RecoveryGrant_expiresAt_idx" ON "RecoveryGrant"("expiresAt");
