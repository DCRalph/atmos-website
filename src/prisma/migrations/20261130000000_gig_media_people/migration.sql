-- People tagged by name (no artist profile) on gig media. Additive only: apply
-- before merging.

-- CreateTable
CREATE TABLE "gig_media_person" (
    "mediaId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "gig_media_person_pkey" PRIMARY KEY ("mediaId","name")
);

-- AddForeignKey
ALTER TABLE "gig_media_person" ADD CONSTRAINT "gig_media_person_mediaId_fkey" FOREIGN KEY ("mediaId") REFERENCES "gig_media"("id") ON DELETE CASCADE ON UPDATE CASCADE;
