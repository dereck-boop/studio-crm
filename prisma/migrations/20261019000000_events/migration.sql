-- Events: studio-closed days and a link to the project (release dates)
ALTER TABLE "Event" ADD COLUMN "closed" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "Event" ADD COLUMN "projectId" TEXT;
ALTER TABLE "Event" ADD CONSTRAINT "Event_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project"("id") ON DELETE SET NULL ON UPDATE CASCADE;
CREATE INDEX "Event_projectId_idx" ON "Event"("projectId");

-- Calendar feed (subscribe from Google / Apple Calendar)
ALTER TABLE "Studio" ADD COLUMN "calendarToken" TEXT;
CREATE UNIQUE INDEX "Studio_calendarToken_key" ON "Studio"("calendarToken");
