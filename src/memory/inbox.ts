import { DataTypes, Model, Op, col } from "sequelize";
import { sequelize } from "@/database";
import { archivedMessage, type ChannelScope } from "@/conversation/history/model";
import { FRANK_MEMORY_BATCH_SIZE, FRANK_MEMORY_DEBOUNCE_MS } from "@/runtime/limits";
import type { VisibleMessage } from "@/conversation/contextTypes";

class LearningMessage extends Model {
  declare guildId: string;
  declare channelId: string;
  declare messageId: string;
  declare payload: string;
  declare learnedPayload: string | null;
  declare pendingSince: Date;
  declare sentAt: Date;
  declare deleted: boolean;
  declare fromBot: boolean;
}

LearningMessage.init({
  guildId: { type: DataTypes.STRING, primaryKey: true },
  channelId: { type: DataTypes.STRING, primaryKey: true },
  messageId: { type: DataTypes.STRING, primaryKey: true },
  payload: { type: DataTypes.TEXT, allowNull: false },
  learnedPayload: { type: DataTypes.TEXT, allowNull: true },
  pendingSince: { type: DataTypes.DATE, allowNull: false },
  sentAt: { type: DataTypes.DATE, allowNull: false },
  deleted: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
  fromBot: { type: DataTypes.BOOLEAN, allowNull: false },
}, { sequelize, tableName: "frank_memory_inbox", timestamps: false,
  indexes: [{ fields: ["guildId", "channelId", "sentAt"] }] });

const pending = { deleted: false, [Op.or]: [{ learnedPayload: null }, { payload: { [Op.ne]: col("learnedPayload") } }] };

export async function stageLearningMessages(scope: ChannelScope, messages: VisibleMessage[]) {
  await sequelize.transaction(async transaction => {
    for (const message of messages) {
      const payload = JSON.stringify(archivedMessage.parse(message));
      const where = { ...scope, messageId: message.id };
      const previous = await LearningMessage.findOne({ where, transaction });
      if (previous?.deleted || previous?.payload === payload) continue;
      if (previous) {
        const known = archivedMessage.parse(JSON.parse(previous.payload));
        if (message.content === known.content && message.lastEdit?.editedAt === known.lastEdit?.editedAt) continue;
        if (Date.parse(message.lastEdit?.editedAt ?? message.createdAt) <
            Date.parse(known.lastEdit?.editedAt ?? known.createdAt)) continue;
      }
      await LearningMessage.upsert({ ...where, payload, learnedPayload: previous?.learnedPayload ?? null,
        pendingSince: previous && previous.payload !== previous.learnedPayload ? previous.pendingSince : new Date(),
        sentAt: new Date(message.createdAt), fromBot: message.fromBot }, { transaction });
    }
  });
}

export async function pendingLearningBatch(scope: ChannelScope) {
  const where = { ...scope, ...pending };
  const count = await LearningMessage.count({ where });
  const oldest = await LearningMessage.findOne({ where, order: [["pendingSince", "ASC"]] });
  const rows = await LearningMessage.findAll({ where, order: [["sentAt", "ASC"], ["messageId", "ASC"]],
    limit: FRANK_MEMORY_BATCH_SIZE });
  return { messages: rows.map(row => archivedMessage.parse(JSON.parse(row.payload))),
    dueAt: oldest ? new Date(count >= FRANK_MEMORY_BATCH_SIZE ? Date.now() : oldest.pendingSince.getTime() + FRANK_MEMORY_DEBOUNCE_MS) : null };
}

export async function completeLearningBatch(scope: ChannelScope, messages: VisibleMessage[]) {
  for (const message of messages) {
    const payload = JSON.stringify(archivedMessage.parse(message));
    // An edit arriving during extraction stays pending for the next batch.
    await LearningMessage.update({ learnedPayload: payload }, { where: { ...scope, messageId: message.id, payload } });
  }
}

export async function deleteLearningMessage(scope: ChannelScope, messageId: string) {
  // Keep a tombstone so a stale runtime snapshot cannot seed the deleted message again.
  await LearningMessage.update({ deleted: true }, { where: { ...scope, messageId } });
}

export async function hasLearningConversation(scope: ChannelScope): Promise<boolean> {
  return await LearningMessage.count({ where: { ...scope, fromBot: true, deleted: false } }) > 0;
}
