-- AlterTable
ALTER TABLE "sellers" ADD COLUMN     "storefront" TEXT;


-- NextPower keeps the shop design it has always had.
UPDATE "sellers" SET "storefront" = 'next-power' WHERE "slug" = 'next-power' AND "storefront" IS NULL;
