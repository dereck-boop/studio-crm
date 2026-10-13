-- Rooms are shown as "Studios": add an address and an online-booking switch.
ALTER TABLE "Room" ADD COLUMN "address" TEXT;
ALTER TABLE "Room" ADD COLUMN "onlineBooking" BOOLEAN NOT NULL DEFAULT true;
