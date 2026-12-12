-- AlterTable
ALTER TABLE "AutopilotCycle" ADD COLUMN     "decisions" INTEGER NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "AutopilotSetting" ADD COLUMN     "delegated" BOOLEAN NOT NULL DEFAULT true;

