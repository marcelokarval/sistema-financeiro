BEGIN IMMEDIATE;

ALTER TABLE "RecurringTransaction" ADD COLUMN "revision" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "RecurringTransaction" ADD COLUMN "scheduleAnchorDay" TEXT;
ALTER TABLE "RecurringTransaction" ADD COLUMN "legacyFloorDay" TEXT;
ALTER TABLE "RecurringTransaction" ADD COLUMN "legacyPauseWithoutStart" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "RecurringTransaction" ADD COLUMN "expectedCategoryId" TEXT;
ALTER TABLE "RecurringTransaction" ADD COLUMN "expectedAccountId" TEXT;
ALTER TABLE "RecurringTransaction" ADD COLUMN "expectedCardId" TEXT;
ALTER TABLE "RecurringTransaction" ADD COLUMN "retainedScheduleJson" TEXT;
ALTER TABLE "RecurringTransaction" ADD COLUMN "pausedPreviousFrequency" TEXT;

-- Só os vínculos ainda presentes e a inatividade são conhecidos no legado.
UPDATE "RecurringTransaction"
SET "legacyPauseWithoutStart" = NOT "isActive",
    "expectedCategoryId" = "categoryId",
    "expectedAccountId" = "accountId",
    "expectedCardId" = "cardId";

CREATE TABLE "RecurringOpenPause" (
    "recurringId" TEXT NOT NULL PRIMARY KEY,
    "fromDay" TEXT NOT NULL,
    CONSTRAINT "RecurringOpenPause_recurringId_fkey" FOREIGN KEY ("recurringId")
        REFERENCES "RecurringTransaction" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE TABLE "RecurringPause" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "recurringId" TEXT NOT NULL,
    "fromDay" TEXT NOT NULL,
    "untilDay" TEXT NOT NULL,
    CONSTRAINT "RecurringPause_recurringId_fkey" FOREIGN KEY ("recurringId")
        REFERENCES "RecurringTransaction" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX "RecurringPause_recurringId_idx" ON "RecurringPause" ("recurringId");

-- BEGIN RECURRING OCCURRENCE DDL
CREATE TABLE "RecurringOccurrence" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "recurringId" TEXT NOT NULL,
    "civilDay" TEXT NOT NULL,
    "financialDay" TEXT NOT NULL,
    "transactionId" TEXT NOT NULL,
    "liveTransactionId" TEXT,
    "commandId" TEXT NOT NULL,
    CONSTRAINT "RecurringOccurrence_liveTransactionId_fkey" FOREIGN KEY ("liveTransactionId")
        REFERENCES "Transaction" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "RecurringOccurrence_liveTransactionId_key" ON "RecurringOccurrence" ("liveTransactionId");
CREATE UNIQUE INDEX "RecurringOccurrence_recurringId_civilDay_key" ON "RecurringOccurrence" ("recurringId", "civilDay");
CREATE INDEX "RecurringOccurrence_financialDay_idx" ON "RecurringOccurrence" ("financialDay");
-- END RECURRING OCCURRENCE DDL

CREATE TABLE "RecurringProcessReceipt" (
    "commandId" TEXT NOT NULL PRIMARY KEY,
    "intentJson" TEXT NOT NULL,
    "resultJson" TEXT NOT NULL
);

COMMIT;
