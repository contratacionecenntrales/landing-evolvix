-- Director per market (country workspace): GLOBAL keeps the CEO's plan on Amazon US.
ALTER TABLE "DirectorPlan" ADD COLUMN "market" TEXT NOT NULL DEFAULT 'GLOBAL';
CREATE INDEX "DirectorPlan_market_createdAt_idx" ON "DirectorPlan"("market", "createdAt");
