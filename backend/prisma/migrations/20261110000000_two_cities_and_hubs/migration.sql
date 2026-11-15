-- Migration: 20261110000000_two_cities_and_hubs
-- Safe, non-destructive schema update enabling 2-city parking network (Moscow & Saint Petersburg)

-- 1. Create Hub table for 14 automated parking hubs
CREATE TABLE IF NOT EXISTS "Hub" (
    "id" TEXT NOT NULL,
    "city" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "district" TEXT NOT NULL,
    "address" TEXT NOT NULL,
    "ceiling" TEXT NOT NULL DEFAULT '2.40 м',
    "hourlyRate" DOUBLE PRECISION NOT NULL DEFAULT 250,
    "dailyRate" DOUBLE PRECISION NOT NULL DEFAULT 1750,
    "monthlyRate" DOUBLE PRECISION NOT NULL DEFAULT 20000,
    "occupiedSeeds" INTEGER[] DEFAULT ARRAY[]::INTEGER[],
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Hub_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "Hub_city_idx" ON "Hub"("city");

-- 2. Alter User table with city division and Parkix Pay wallet
ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "city" TEXT NOT NULL DEFAULT 'moscow';
ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "walletBalance" DOUBLE PRECISION NOT NULL DEFAULT 4850;

-- 3. Create Car table for user ANPR vehicle garage
CREATE TABLE IF NOT EXISTS "Car" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "plate" TEXT NOT NULL,
    "model" TEXT NOT NULL DEFAULT 'Основной автомобиль ANPR',
    "vehClass" TEXT NOT NULL DEFAULT 'sedan',
    "cityTag" TEXT NOT NULL DEFAULT 'МСК',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Car_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "Car_userId_idx" ON "Car"("userId");

ALTER TABLE "Car" DROP CONSTRAINT IF EXISTS "Car_userId_fkey";
ALTER TABLE "Car" ADD CONSTRAINT "Car_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- 4. Alter Room (parking spot) table with hub, level, sector, and amenities
ALTER TABLE "Room" ADD COLUMN IF NOT EXISTS "hubId" TEXT;
ALTER TABLE "Room" ADD COLUMN IF NOT EXISTS "city" TEXT NOT NULL DEFAULT 'moscow';
ALTER TABLE "Room" ADD COLUMN IF NOT EXISTS "level" TEXT NOT NULL DEFAULT '-1';
ALTER TABLE "Room" ADD COLUMN IF NOT EXISTS "sector" TEXT NOT NULL DEFAULT 'A';
ALTER TABLE "Room" ADD COLUMN IF NOT EXISTS "slotCode" TEXT;
ALTER TABLE "Room" ADD COLUMN IF NOT EXISTS "isEv" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "Room" ADD COLUMN IF NOT EXISTS "isXxl" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "Room" ADD COLUMN IF NOT EXISTS "isNearLift" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "Room" ADD COLUMN IF NOT EXISTS "walkMeters" INTEGER NOT NULL DEFAULT 15;

CREATE INDEX IF NOT EXISTS "Room_hubId_level_idx" ON "Room"("hubId", "level");
CREATE INDEX IF NOT EXISTS "Room_city_idx" ON "Room"("city");

ALTER TABLE "Room" DROP CONSTRAINT IF EXISTS "Room_hubId_fkey";
ALTER TABLE "Room" ADD CONSTRAINT "Room_hubId_fkey" FOREIGN KEY ("hubId") REFERENCES "Hub"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- 5. Alter Booking table with pass metadata
ALTER TABLE "Booking" ADD COLUMN IF NOT EXISTS "paidAmount" DOUBLE PRECISION NOT NULL DEFAULT 0;
ALTER TABLE "Booking" ADD COLUMN IF NOT EXISTS "pinCode" TEXT DEFAULT '#1234';
ALTER TABLE "Booking" ADD COLUMN IF NOT EXISTS "qrToken" TEXT;
