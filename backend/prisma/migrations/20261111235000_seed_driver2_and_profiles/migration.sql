-- Migration: 20261111235000_seed_driver2_and_profiles
-- Ensure driver2 (Saint Petersburg) and complete driver1 profile exist in PostgreSQL

INSERT INTO "User" ("id", "login", "email", "name", "phone", "role", "city", "vehiclePlate", "walletBalance", "passwordHash", "createdAt", "updatedAt")
VALUES (
  'u-driver2',
  '10000002',
  'driver2@parkix.ru',
  'Елена Васильева (Водитель)',
  '+7 (999) 222-33-44',
  'user',
  'spb',
  'О 123 ОО 777',
  3200,
  'pbkdf2$100000$1112131415161718191a1b1c1d1e1f20$d7a0b3478f020f2d2433f0880d57a5f36dfceb4dad92c0e8f619da37de035b51',
  CURRENT_TIMESTAMP,
  CURRENT_TIMESTAMP
)
ON CONFLICT ("email") DO UPDATE SET
  "login" = EXCLUDED."login",
  "name" = EXCLUDED."name",
  "phone" = EXCLUDED."phone",
  "role" = EXCLUDED."role",
  "city" = EXCLUDED."city",
  "vehiclePlate" = EXCLUDED."vehiclePlate",
  "walletBalance" = EXCLUDED."walletBalance",
  "passwordHash" = EXCLUDED."passwordHash";

UPDATE "User" SET
  "phone" = '+7 (999) 842-10-77',
  "vehiclePlate" = 'А 777 МР 97',
  "name" = 'Александр Волков'
WHERE "id" = 'u-driver1';
