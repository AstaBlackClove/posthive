-- CreateTable
CREATE TABLE "PostReview" (
    "id" TEXT NOT NULL,
    "postJobId" TEXT NOT NULL,
    "result" TEXT NOT NULL,
    "note" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PostReview_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "PostReview_postJobId_createdAt_idx" ON "PostReview"("postJobId", "createdAt");

-- AddForeignKey
ALTER TABLE "PostReview" ADD CONSTRAINT "PostReview_postJobId_fkey" FOREIGN KEY ("postJobId") REFERENCES "PostJob"("id") ON DELETE CASCADE ON UPDATE CASCADE;
