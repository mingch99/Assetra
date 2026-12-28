-- Everything runs in one transaction: either all of it applies or none of it.
BEGIN;

-- Remove 'Cash' from "AssetType". Postgres cannot drop an enum value, so the type is recreated.
-- There is no DELETE on purpose: if a 'Cash' row still exists, the cast fails and rolls everything back.
CREATE TYPE "AssetType_new" AS ENUM ('Stock', 'ETF', 'Crypto');
ALTER TABLE "Asset" ALTER COLUMN "type" TYPE "AssetType_new" USING ("type"::text::"AssetType_new");
ALTER TYPE "AssetType" RENAME TO "AssetType_old";
ALTER TYPE "AssetType_new" RENAME TO "AssetType";
DROP TYPE "AssetType_old";

-- Data in these columns is deleted permanently.
ALTER TABLE "User" DROP COLUMN "debtAmount",
DROP COLUMN "realEstateAmount";

COMMIT;
