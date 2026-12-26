import type { Prisma } from "@prisma/client";

export const SAVINGS_ACHIEVEMENT_ID = "meta-conquistada";

export async function recordFirstSavingsAchievement(tx: Prisma.TransactionClient, achievedAt: Date): Promise<void> {
  await tx.$executeRaw`
    INSERT INTO "AchievementMilestone" ("id", "unlockedAt")
    VALUES (${SAVINGS_ACHIEVEMENT_ID}, ${achievedAt})
    ON CONFLICT ("id") DO NOTHING
  `;
}
