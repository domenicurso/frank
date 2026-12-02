import { sequelize } from "@/database";
import { DataTypes, Model, Op } from "sequelize";
import type { InitiativeProposal } from "@/frank/initiativePolicy";

export class InitiativeRecord extends Model {
  declare id: number;
  declare guildId: string;
  declare channelId: string;
  declare sourceId: string;
  declare contextKey: string;
  declare activityAt: Date;
  declare dueAt: Date;
  declare proposal: string;
  declare status: "planned" | "quiet" | "claimed" | "sent" | "cancelled";
  declare attemptedAt: Date | null;
  declare recipientId: string;
  declare pinged: boolean;
}
InitiativeRecord.init({
  id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true },
  guildId: { type: DataTypes.STRING, allowNull: false },
  channelId: { type: DataTypes.STRING, allowNull: false },
  sourceId: { type: DataTypes.STRING, allowNull: false },
  contextKey: { type: DataTypes.STRING, allowNull: false },
  activityAt: { type: DataTypes.DATE, allowNull: false },
  dueAt: { type: DataTypes.DATE, allowNull: false },
  proposal: { type: DataTypes.TEXT, allowNull: false },
  status: { type: DataTypes.STRING, allowNull: false },
  attemptedAt: { type: DataTypes.DATE, allowNull: true },
  recipientId: { type: DataTypes.STRING, allowNull: false },
  pinged: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
}, { sequelize, tableName: "frank_initiatives", timestamps: false,
  indexes: [{ unique: true, fields: ["guildId", "channelId", "sourceId"] }, { fields: ["status", "dueAt"] }] });

class InitiativePreference extends Model {
  declare guildId: string;
  declare userId: string;
  declare optedOut: boolean;
}
InitiativePreference.init({
  guildId: { type: DataTypes.STRING, primaryKey: true },
  userId: { type: DataTypes.STRING, primaryKey: true },
  optedOut: { type: DataTypes.BOOLEAN, allowNull: false },
}, { sequelize, tableName: "frank_initiative_preferences", timestamps: false });

export async function setInitiativeNotifications(guildId: string, userId: string, enabled: boolean) {
  await InitiativePreference.upsert({ guildId, userId, optedOut: !enabled });
}

export async function isNotificationOptedOut(guildId: string, userId: string) {
  return (await InitiativePreference.findOne({ where: { guildId, userId } }))?.optedOut ?? false;
}

export async function recentInitiativeAttempts(guildId: string) {
  return InitiativeRecord.findAll({ where: { guildId, attemptedAt: { [Op.gt]: new Date(Date.now() - 86400_000) } } });
}

export async function saveInitiative(options: {
  guildId: string; channelId: string; sourceId: string; contextKey: string; activityAt: Date; proposal: InitiativeProposal | null;
}) {
  await InitiativeRecord.findOrCreate({ where: { guildId: options.guildId, channelId: options.channelId,
    sourceId: options.sourceId }, defaults: { ...options, proposal: JSON.stringify(options.proposal),
    dueAt: options.proposal ? new Date(options.proposal.dueAt) : new Date(),
    recipientId: options.proposal?.recipientId ?? "", status: options.proposal ? "planned" : "quiet" } });
}

export async function claimInitiative(id: number) {
  const [count] = await InitiativeRecord.update({ status: "claimed", attemptedAt: new Date() },
    { where: { id, status: "planned" } });
  return count === 1;
}

class InitiativeChannel extends Model {
  declare guildId: string;
  declare channelId: string;
  declare enabled: boolean;
}
InitiativeChannel.init({
  guildId: { type: DataTypes.STRING, primaryKey: true },
  channelId: { type: DataTypes.STRING, primaryKey: true },
  enabled: { type: DataTypes.BOOLEAN, allowNull: false },
}, { sequelize, tableName: "frank_initiative_channels", timestamps: false });

export async function setChannelInitiative(guildId: string, channelId: string, enabled: boolean) {
  await InitiativeChannel.upsert({ guildId, channelId, enabled });
}

export async function channelInitiativeEnabled(guildId: string, channelId: string) {
  return (await InitiativeChannel.findOne({ where: { guildId, channelId } }))?.enabled ?? true;
}
