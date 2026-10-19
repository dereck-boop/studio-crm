-- Online booking form: first/last name, artist/project, social link and the service requested
ALTER TABLE "Booking" ADD COLUMN "requestFirstName" TEXT;
ALTER TABLE "Booking" ADD COLUMN "requestLastName" TEXT;
ALTER TABLE "Booking" ADD COLUMN "requestArtist" TEXT;
ALTER TABLE "Booking" ADD COLUMN "requestSocial" TEXT;
ALTER TABLE "Booking" ADD COLUMN "requestService" TEXT;
