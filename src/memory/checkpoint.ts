import { sequelize } from "@/database";
import { z } from "zod";
import { DataTypes, Model } from "sequelize";
import type { VisibleMessage } from "@/conversation/contextTypes";

class MemoryCheckpoint extends Model {
  declare guildId: string;
  declare channelId: string;
  declare fingerprints: string;
}
MemoryCheckpoint.init({ guildId: { type: DataTypes.STRING, primaryKey: true },
  channelId: { type: DataTypes.STRING, primaryKey: true }, fingerprints: { type: DataTypes.TEXT, allowNull: false },
}, { sequelize, tableName: "frank_memory_checkpoints", timestamps: false });

function fingerprint(message: VisibleMessage) {
  return JSON.stringify([message.id, message.content, message.lastEdit?.editedAt ?? null]);
}

export async function unseenMemoryMessages(guildId: string, channelId: string, messages: VisibleMessage[]) {
  const checkpoint = await MemoryCheckpoint.findOne({ where: { guildId, channelId } });
  const known = new Set(checkpoint ? z.array(z.string()).parse(JSON.parse(checkpoint.fingerprints)) : []);
  return messages.filter(message => !known.has(fingerprint(message)));
}

export async function checkpointMemory(guildId: string, channelId: string, messages: VisibleMessage[]) {
  await MemoryCheckpoint.upsert({ guildId, channelId, fingerprints: JSON.stringify(messages.map(fingerprint)) });
}
