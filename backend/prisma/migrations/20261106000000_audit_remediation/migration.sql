-- Migration: 20261106000000_audit_remediation
-- Safe, non-destructive schema update aligning Prisma with application domain

-- 1. Enable btree_gist for exclusion constraints
CREATE EXTENSION IF NOT EXISTS btree_gist;

-- 2. Alter User table
ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "login" TEXT;
ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "phone" TEXT;
ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "role" TEXT NOT NULL DEFAULT 'user';
ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "vehiclePlate" TEXT;
ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "passwordHash" TEXT NOT NULL DEFAULT '';
ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "salt" TEXT;
ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;

-- Backfill login for existing users if null
UPDATE "User" SET "login" = '00000001', "role" = 'admin', "passwordHash" = 'pbkdf2$100000$0102030405060708090a0b0c0d0e0f10$4666e5962c22a221dc89bafcf38102d34ba599ddc25267143b049a320da79433' WHERE "email" = 'admin@parkix.ru' AND ("login" IS NULL OR "login" = '');
UPDATE "User" SET "login" = '10000001', "role" = 'user', "vehiclePlate" = 'А 777 АА 11', "passwordHash" = 'pbkdf2$100000$1112131415161718191a1b1c1d1e1f20$d7a0b3478f020f2d2433f0880d57a5f36dfceb4dad92c0e8f619da37de035b51' WHERE "email" = 'driver1@parkix.ru' AND ("login" IS NULL OR "login" = '');
UPDATE "User" SET "login" = '10000002', "role" = 'user', "vehiclePlate" = 'О 123 ОО 777', "passwordHash" = 'pbkdf2$100000$1112131415161718191a1b1c1d1e1f20$d7a0b3478f020f2d2433f0880d57a5f36dfceb4dad92c0e8f619da37de035b51' WHERE "email" = 'driver2@parkix.ru' AND ("login" IS NULL OR "login" = '');
UPDATE "User" SET "login" = id WHERE "login" IS NULL OR "login" = '';

-- Ensure default seed users exist for initial bootstrap without overwriting existing passwords
INSERT INTO "User" ("id", "login", "email", "name", "role", "passwordHash", "createdAt", "updatedAt")
VALUES
    ('u-admin', '00000001', 'admin@parkix.ru', 'Администратор Паркинга', 'admin', 'pbkdf2$100000$0102030405060708090a0b0c0d0e0f10$4666e5962c22a221dc89bafcf38102d34ba599ddc25267143b049a320da79433', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    ('u-driver1', '10000001', 'driver1@parkix.ru', 'Алексей Морозов (Водитель)', 'user', 'pbkdf2$100000$1112131415161718191a1b1c1d1e1f20$d7a0b3478f020f2d2433f0880d57a5f36dfceb4dad92c0e8f619da37de035b51', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
ON CONFLICT ("email") DO NOTHING;

ALTER TABLE "User" ALTER COLUMN "login" SET NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS "User_login_key" ON "User"("login");

-- 3. Create Session table
CREATE TABLE IF NOT EXISTS "Session" (
    "id" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastUsedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "userAgent" TEXT,
    "ipAddress" TEXT,

    CONSTRAINT "Session_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "Session_tokenHash_key" ON "Session"("tokenHash");
CREATE INDEX IF NOT EXISTS "Session_userId_idx" ON "Session"("userId");
CREATE INDEX IF NOT EXISTS "Session_tokenHash_idx" ON "Session"("tokenHash");

ALTER TABLE "Session" DROP CONSTRAINT IF EXISTS "Session_userId_fkey";
ALTER TABLE "Session" ADD CONSTRAINT "Session_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- 4. Alter Room table
ALTER TABLE "Room" ADD COLUMN IF NOT EXISTS "zone" TEXT NOT NULL DEFAULT 'business';
ALTER TABLE "Room" ADD COLUMN IF NOT EXISTS "hourlyRate" DOUBLE PRECISION NOT NULL DEFAULT 100;
ALTER TABLE "Room" ADD COLUMN IF NOT EXISTS "locationHint" TEXT;
ALTER TABLE "Room" ADD COLUMN IF NOT EXISTS "features" TEXT[] DEFAULT ARRAY[]::TEXT[];

-- Backfill existing sample spots with parking properties
UPDATE "Room" SET "zone" = 'business', "hourlyRate" = 200, "locationHint" = 'Подземный паркинг, сектор A, у скоростного лифта БЦ', "features" = ARRAY['ev_charging', 'oversized_suv', 'covered']::TEXT[] WHERE "code" = 'BC-01';
UPDATE "Room" SET "zone" = 'business', "hourlyRate" = 200, "locationHint" = 'Подземный паркинг, сектор A, ряд 2', "features" = ARRAY['covered', 'oversized_suv']::TEXT[] WHERE "code" = 'BC-02';
UPDATE "Room" SET "zone" = 'business', "hourlyRate" = 220, "locationHint" = 'Подземный паркинг, сектор A, зарядная колонна #3', "features" = ARRAY['ev_charging', 'covered']::TEXT[] WHERE "code" = 'BC-03';
UPDATE "Room" SET "zone" = 'business', "hourlyRate" = 200, "locationHint" = 'Подземный паркинг, сектор B, увеличенные места', "features" = ARRAY['oversized_suv', 'covered']::TEXT[] WHERE "code" = 'BC-04';

-- 5. Alter Booking table
ALTER TABLE "Booking" ADD COLUMN IF NOT EXISTS "vehiclePlate" TEXT;
ALTER TABLE "Booking" ADD COLUMN IF NOT EXISTS "totalAmount" DOUBLE PRECISION NOT NULL DEFAULT 0;
ALTER TABLE "Booking" ADD COLUMN IF NOT EXISTS "isOvertime" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "Booking" ADD COLUMN IF NOT EXISTS "extendedCount" INTEGER NOT NULL DEFAULT 0;

CREATE INDEX IF NOT EXISTS "Booking_userId_idx" ON "Booking"("userId");
CREATE INDEX IF NOT EXISTS "Booking_status_idx" ON "Booking"("status");

-- Change onDelete constraint on room from CASCADE to RESTRICT to protect historical audit trail
ALTER TABLE "Booking" DROP CONSTRAINT IF EXISTS "Booking_roomId_fkey";
ALTER TABLE "Booking" ADD CONSTRAINT "Booking_roomId_fkey" FOREIGN KEY ("roomId") REFERENCES "Room"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- 6. Add PostgreSQL exclusion constraint against concurrent interval overlaps on the same spot
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'booking_no_overlapping_active_ranges'
    ) THEN
        ALTER TABLE "Booking" ADD CONSTRAINT "booking_no_overlapping_active_ranges"
        EXCLUDE USING gist (
            "roomId" WITH =,
            tsrange("startTime", "endTime") WITH &&
        )
        WHERE ("status" NOT IN ('cancelled', 'completed'));
    END IF;
END $$;
