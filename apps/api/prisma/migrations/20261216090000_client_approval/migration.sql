-- AlterTable
ALTER TABLE "PostJob" ADD COLUMN "shareToken" TEXT;
ALTER TABLE "PostJob" ADD COLUMN "shareTokenExpiresAt" TIMESTAMP(3);
CREATE UNIQUE INDEX "PostJob_shareToken_key" ON "PostJob"("shareToken");
