BEGIN IMMEDIATE;

CREATE TABLE IF NOT EXISTS "AchievementMilestone" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "unlockedAt" DATETIME
);

-- A flag legada prova apenas que o marco já era reconhecido.
INSERT INTO "AchievementMilestone" ("id", "unlockedAt")
SELECT 'meta-conquistada', NULL
WHERE EXISTS (SELECT 1 FROM "SavingsGoal" WHERE "isCompleted" = true)
ON CONFLICT ("id") DO NOTHING;

COMMIT;
