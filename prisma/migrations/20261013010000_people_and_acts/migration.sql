-- Job title for contacts at companies; raw band/artist name on leads.
ALTER TABLE "Contact" ADD COLUMN "title" TEXT;
ALTER TABLE "Lead" ADD COLUMN "artistName" TEXT;
