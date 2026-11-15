-- CreateTable User
CREATE TABLE IF NOT EXISTS "User" (
    "id" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "name" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "User_pkey" PRIMARY KEY ("id")
);

-- CreateTable Room
CREATE TABLE IF NOT EXISTS "Room" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "capacity" INTEGER NOT NULL,
    "equipment" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "status" TEXT NOT NULL DEFAULT 'available',
    "note" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Room_pkey" PRIMARY KEY ("id")
);

-- CreateTable Booking
CREATE TABLE IF NOT EXISTS "Booking" (
    "id" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "type" TEXT NOT NULL DEFAULT 'meeting',
    "roomId" TEXT NOT NULL,
    "userId" TEXT,
    "organizerName" TEXT,
    "organizerEmail" TEXT,
    "startTime" TIMESTAMP(3) NOT NULL,
    "endTime" TIMESTAMP(3) NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'confirmed',
    "prepMinutesBefore" INTEGER NOT NULL DEFAULT 0,
    "prepMinutesAfter" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Booking_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "User_email_key" ON "User"("email");

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "Room_code_key" ON "Room"("code");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "Booking_roomId_startTime_endTime_idx" ON "Booking"("roomId", "startTime", "endTime");

-- AddForeignKey
ALTER TABLE "Booking" DROP CONSTRAINT IF EXISTS "Booking_roomId_fkey";
ALTER TABLE "Booking" ADD CONSTRAINT "Booking_roomId_fkey" FOREIGN KEY ("roomId") REFERENCES "Room"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Booking" DROP CONSTRAINT IF EXISTS "Booking_userId_fkey";
ALTER TABLE "Booking" ADD CONSTRAINT "Booking_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Seed initial default users
INSERT INTO "User" ("id", "email", "name", "createdAt")
VALUES
    ('u-1', 'driver1@parkix.ru', 'Алексей Морозов (Водитель)', CURRENT_TIMESTAMP),
    ('u-2', 'admin@parkix.ru', 'Администратор Паркинга', CURRENT_TIMESTAMP),
    ('u-3', 'driver2@parkix.ru', 'Елена Васильева (Водитель)', CURRENT_TIMESTAMP)
ON CONFLICT ("email") DO NOTHING;

-- Seed initial default spots
INSERT INTO "Room" ("id", "code", "name", "capacity", "equipment", "status", "note", "createdAt", "updatedAt")
VALUES
    ('sp-bc-01', 'BC-01', 'Бизнес-Сити #BC-01 (VIP Ближнее)', 1, ARRAY['ev_charging', 'covered']::TEXT[], 'available', 'Широкое место 2.8м, подземный паркинг БЦ', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    ('sp-bc-02', 'BC-02', 'Бизнес-Сити #BC-02 (Стандарт)', 1, ARRAY['covered']::TEXT[], 'reserved', 'Удобный заезд с бульвара', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    ('sp-bc-03', 'BC-03', 'Бизнес-Сити #BC-03 (Электро-зарядка 22kW)', 1, ARRAY['ev_charging', 'covered']::TEXT[], 'available', 'Зарядная станция Type 2 / CCS2', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    ('sp-bc-04', 'BC-04', 'Бизнес-Сити #BC-04 (Кроссовер/SUV)', 1, ARRAY['oversized_suv', 'covered']::TEXT[], 'available', 'Увеличенный габарит для Toyota RAV4 / BMW X5', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
ON CONFLICT ("code") DO NOTHING;
