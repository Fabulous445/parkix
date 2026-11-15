-- Migration: 20261111000000_remove_admin_role
-- Non-destructive removal of administrative role and standardization of all accounts to regular user/driver

-- 1. Ensure role column exists with default 'user'
ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "role" TEXT NOT NULL DEFAULT 'user';

-- 2. Migrate any existing admin users to regular users (preserving user accounts and all related data)
UPDATE "User" SET "role" = 'user' WHERE "role" = 'admin';

-- 3. Ensure column default is 'user'
ALTER TABLE "User" ALTER COLUMN "role" SET DEFAULT 'user';
