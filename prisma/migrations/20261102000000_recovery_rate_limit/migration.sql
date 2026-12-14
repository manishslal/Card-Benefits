CREATE TABLE "RecoveryRateLimit" (
  "key" TEXT NOT NULL,
  "count" INTEGER NOT NULL,
  "expiresAt" TIMESTAMP(3) NOT NULL,
  "reservationId" TEXT,
  CONSTRAINT "RecoveryRateLimit_pkey" PRIMARY KEY ("key")
);
CREATE INDEX "RecoveryRateLimit_expiresAt_idx" ON "RecoveryRateLimit"("expiresAt");
