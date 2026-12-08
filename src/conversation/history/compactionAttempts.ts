import { randomUUID } from "node:crypto";
import { DataTypes, Model, Op } from "sequelize";
import { sequelize } from "@/database";
import type { ChannelScope } from "./model";

class CompactionAttempt extends Model {}

CompactionAttempt.init({
  guildId: { type: DataTypes.STRING, primaryKey: true },
  channelId: { type: DataTypes.STRING, primaryKey: true },
  claimId: { type: DataTypes.STRING, allowNull: false },
  nextAttemptAt: { type: DataTypes.DATE, allowNull: false },
}, { sequelize, tableName: "frank_compaction_attempts", timestamps: false });

export async function reserveCompaction(scope: ChannelScope): Promise<string | null> {
  await CompactionAttempt.bulkCreate([{ ...scope, claimId: "", nextAttemptAt: new Date(0) }], { ignoreDuplicates: true });
  const claimId = randomUUID();
  // Reserve before provider I/O so failures, cancellation, and restarts all retain the cooldown.
  const [changed] = await CompactionAttempt.update({ claimId, nextAttemptAt: new Date(Date.now() + 15 * 60_000) },
    { where: { ...scope, nextAttemptAt: { [Op.lte]: new Date() } } });
  return changed === 1 ? claimId : null;
}

export async function finishCompaction(scope: ChannelScope, claimId: string): Promise<void> {
  // Even successful backlog processing should not add a model call to every reply.
  await CompactionAttempt.update({ nextAttemptAt: new Date(Date.now() + 60_000) }, { where: { ...scope, claimId } });
}
