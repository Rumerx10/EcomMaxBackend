-- CreateEnum
CREATE TYPE "PlatformEntryKind" AS ENUM ('COST', 'RETURN');

-- CreateTable
CREATE TABLE "platform_members" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "note" TEXT,
    "archivedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "platform_members_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "platform_ledger_entries" (
    "id" UUID NOT NULL,
    "kind" "PlatformEntryKind" NOT NULL DEFAULT 'COST',
    "title" TEXT NOT NULL,
    "category" TEXT,
    "amount" DECIMAL(12,2) NOT NULL,
    "date" DATE NOT NULL,
    "memberId" UUID NOT NULL,
    "note" TEXT,
    "createdById" UUID,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "platform_ledger_entries_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "platform_ledger_entries_date_id_idx" ON "platform_ledger_entries"("date" DESC, "id" DESC);

-- CreateIndex
CREATE INDEX "platform_ledger_entries_memberId_idx" ON "platform_ledger_entries"("memberId");

-- AddForeignKey
ALTER TABLE "platform_ledger_entries" ADD CONSTRAINT "platform_ledger_entries_memberId_fkey" FOREIGN KEY ("memberId") REFERENCES "platform_members"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "platform_ledger_entries" ADD CONSTRAINT "platform_ledger_entries_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "platform_admins"("id") ON DELETE SET NULL ON UPDATE CASCADE;
