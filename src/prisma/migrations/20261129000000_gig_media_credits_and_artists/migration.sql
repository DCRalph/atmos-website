-- Photo credits and artist tags on gig media (PR #170). Additive only: applied
-- to production by hand before that merge.

-- AlterTable
ALTER TABLE "gig_media" ADD COLUMN     "creditName" TEXT,
ADD COLUMN     "creditUrl" TEXT;

-- CreateTable
CREATE TABLE "gig_media_artist" (
    "mediaId" TEXT NOT NULL,
    "artistProfileId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "gig_media_artist_pkey" PRIMARY KEY ("mediaId","artistProfileId")
);

-- CreateIndex
CREATE INDEX "gig_media_artist_artistProfileId_idx" ON "gig_media_artist"("artistProfileId");

-- AddForeignKey
ALTER TABLE "gig_media_artist" ADD CONSTRAINT "gig_media_artist_mediaId_fkey" FOREIGN KEY ("mediaId") REFERENCES "gig_media"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "gig_media_artist" ADD CONSTRAINT "gig_media_artist_artistProfileId_fkey" FOREIGN KEY ("artistProfileId") REFERENCES "artist_profile"("id") ON DELETE CASCADE ON UPDATE CASCADE;
