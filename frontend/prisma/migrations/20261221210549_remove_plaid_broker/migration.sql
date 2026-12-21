/*
  Warnings:

  - The values [SYNCED] on the enum `AssetSource` will be removed. If these variants are still used in the database, this will fail.
  - You are about to drop the column `connectionId` on the `Asset` table. All the data in the column will be lost.
  - You are about to drop the column `externalId` on the `Asset` table. All the data in the column will be lost.
  - You are about to drop the `BrokerConnection` table. If the table is not empty, all the data it contains will be lost.

*/
-- AlterEnum
BEGIN;
DELETE FROM "Asset" WHERE "source" = 'SYNCED';
CREATE TYPE "AssetSource_new" AS ENUM ('MANUAL');
ALTER TABLE "public"."Asset" ALTER COLUMN "source" DROP DEFAULT;
ALTER TABLE "Asset" ALTER COLUMN "source" TYPE "AssetSource_new" USING ("source"::text::"AssetSource_new");
ALTER TYPE "AssetSource" RENAME TO "AssetSource_old";
ALTER TYPE "AssetSource_new" RENAME TO "AssetSource";
DROP TYPE "public"."AssetSource_old";
ALTER TABLE "Asset" ALTER COLUMN "source" SET DEFAULT 'MANUAL';
COMMIT;

-- DropForeignKey
ALTER TABLE "Asset" DROP CONSTRAINT "Asset_connectionId_fkey";

-- DropForeignKey
ALTER TABLE "BrokerConnection" DROP CONSTRAINT "BrokerConnection_userId_fkey";

-- DropIndex
DROP INDEX "Asset_connectionId_idx";

-- DropIndex
DROP INDEX "Asset_userId_externalId_key";

-- DropIndex
DROP INDEX "Asset_userId_source_type_idx";

-- AlterTable
ALTER TABLE "Asset" DROP COLUMN "connectionId",
DROP COLUMN "externalId";

-- DropTable
DROP TABLE "BrokerConnection";

-- DropEnum
DROP TYPE "BrokerConnectionStatus";
