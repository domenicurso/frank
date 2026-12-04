import { DataTypes, Model } from "sequelize";
import { z } from "zod";
import { sequelize } from "@/database";

const settingsSchema = z.object({ enabled: z.boolean().default(false), tools: z.boolean().default(true),
  inputs: z.boolean().default(false), output: z.boolean().default(true), decisions: z.boolean().default(true),
  destination: z.string().regex(/^\d{17,20}$/).nullable().default(null) });
export type TraceSettings = z.infer<typeof settingsSchema>;

class TraceConfig extends Model { declare guildId: string; declare settings: string; }
TraceConfig.init({ guildId: { type: DataTypes.STRING, primaryKey: true }, settings: { type: DataTypes.TEXT, allowNull: false } },
  { sequelize, tableName: "frank_trace_settings", timestamps: false });

export async function getTraceSettings(guildId: string): Promise<TraceSettings> {
  const record = await TraceConfig.findByPk(guildId);
  return settingsSchema.parse(record ? JSON.parse(record.settings) : {});
}

export async function updateTraceSettings(guildId: string, changes: Partial<TraceSettings>) {
  const settings = settingsSchema.parse({ ...await getTraceSettings(guildId), ...changes });
  await TraceConfig.upsert({ guildId, settings: JSON.stringify(settings) });
}
