import { sequelize } from "@/database";
import { DataTypes, Model, Op, type InferAttributes, type InferCreationAttributes } from "sequelize";

class UserIgnore extends Model<InferAttributes<UserIgnore>, InferCreationAttributes<UserIgnore>> {
  declare guildId: string;
  declare userId: string;
  declare expiresAt: Date | null;
}

UserIgnore.init({
  guildId: { type: DataTypes.STRING, primaryKey: true },
  userId: { type: DataTypes.STRING, primaryKey: true },
  expiresAt: { type: DataTypes.DATE, allowNull: true },
}, { sequelize, tableName: "frank_user_ignores", timestamps: false });

export function ignoreExpiry(duration: string | null, now = Date.now()): Date | null {
  if (duration === null) return null;
  const match = /^([1-9]\d*)\s*([smhdw])$/i.exec(duration.trim());
  if (!match) throw new RangeError("Use a duration such as 30m, 2h, or 7d, or omit it for indefinitely.");
  const units: Record<string, number> = { s: 1000, m: 60_000, h: 3_600_000, d: 86_400_000, w: 604_800_000 };
  const timestamp = now + Number(match[1]) * (units[match[2]?.toLowerCase() ?? ""] ?? 0);
  if (!Number.isSafeInteger(timestamp) || timestamp > 8.64e15) throw new RangeError("That duration is too large.");
  return new Date(timestamp);
}

export async function setUserIgnore(guildId: string, userId: string, expiresAt: Date | null): Promise<void> {
  await UserIgnore.upsert({ guildId, userId, expiresAt });
}

export async function removeUserIgnore(guildId: string, userId: string): Promise<void> {
  await UserIgnore.destroy({ where: { guildId, userId } });
}

export async function isUserIgnored(guildId: string | null, userId: string | null | undefined): Promise<boolean> {
  if (!guildId || !userId) return false;
  const ignore = await UserIgnore.findOne({ where: { guildId, userId } });
  return ignore !== null && (ignore.expiresAt === null || ignore.expiresAt.getTime() > Date.now());
}

export async function listUserIgnores(guildId: string) {
  return UserIgnore.findAll({ where: { guildId,
    [Op.or]: [{ expiresAt: null }, { expiresAt: { [Op.gt]: new Date() } }],
  }, order: [["userId", "ASC"]] });
}
