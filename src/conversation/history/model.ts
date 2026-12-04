import { DataTypes, Model } from "sequelize";
import { z } from "zod";
import { sequelize } from "@/database";

export type ChannelScope = { guildId: string; channelId: string };
export const archivedMessage = z.object({
  id: z.string(), authorId: z.string(), authorName: z.string(), authorUsername: z.string(), content: z.string(),
  mentionsBot: z.boolean(), repliesToBot: z.boolean().optional(), replyToMessageId: z.string().nullable(),
  replyPreview: z.object({ authorName: z.string(), authorUsername: z.string(), content: z.string() }).nullable().optional(),
  mentionedUsers: z.array(z.object({ id: z.string(), username: z.string(), displayName: z.string() })).optional(),
  mentionedChannels: z.array(z.object({ id: z.string(), name: z.string() })).optional(),
  attachments: z.array(z.object({ name: z.string(), contentType: z.string(), url: z.string() })).optional(),
  lastEdit: z.object({ oldContent: z.string().nullable(), editedAt: z.string().datetime() }).nullable().optional(),
  createdAt: z.string().datetime(), fromBot: z.boolean(),
});
export const digestSchema = z.object({
  summary: z.string().max(6500),
  openThreads: z.array(z.object({ messageId: z.string(), authorId: z.string(), context: z.string().max(240) })).max(12),
});
export type ConversationDigest = z.infer<typeof digestSchema>;

export class TranscriptMessage extends Model {
  declare guildId: string; declare channelId: string; declare messageId: string;
  declare sentAt: Date; declare payload: string | null; declare deleted: boolean;
}
TranscriptMessage.init({ guildId: { type: DataTypes.STRING, primaryKey: true }, channelId: { type: DataTypes.STRING, primaryKey: true },
  messageId: { type: DataTypes.STRING, primaryKey: true }, sentAt: { type: DataTypes.DATE, allowNull: false },
  payload: { type: DataTypes.TEXT, allowNull: true }, deleted: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
}, { sequelize, tableName: "frank_transcript_messages", timestamps: false,
  indexes: [{ fields: ["guildId", "channelId", "sentAt", "messageId"] }] });

export class TranscriptCheckpoint extends Model {
  declare guildId: string; declare channelId: string; declare version: number;
  declare throughAt: Date | null; declare throughId: string | null; declare digest: string | null; declare retainedIds: string;
}
TranscriptCheckpoint.init({ guildId: { type: DataTypes.STRING, primaryKey: true }, channelId: { type: DataTypes.STRING, primaryKey: true },
  version: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 }, throughAt: { type: DataTypes.DATE, allowNull: true },
  throughId: { type: DataTypes.STRING, allowNull: true }, digest: { type: DataTypes.TEXT, allowNull: true },
  retainedIds: { type: DataTypes.TEXT, allowNull: false, defaultValue: "[]" },
}, { sequelize, tableName: "frank_transcript_checkpoints", timestamps: false });
