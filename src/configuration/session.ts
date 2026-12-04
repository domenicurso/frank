import { z } from "zod";
import { PermissionFlagsBits, type PermissionsBitField } from "discord.js";

export const configPages = ["conversation", "channels", "people", "followups", "debug"] as const;
export const pageSchema = z.enum(configPages);
export type ConfigPage = z.infer<typeof pageSchema>;
const actionSchema = z.enum(["page", "attention", "mentions", "replies", "reactions", "cap", "cooldown",
  "cooldown_form", "cooldown_save", "allow", "deny", "clear_channels", "person", "ignore", "unignore",
  "ignore_form", "ignore_save", "initiative", "notifications", "debug_enabled", "debug_tools", "debug_output", "debug_inputs", "debug_decisions", "debug_destination", "debug_same"]);
const sessionSchema = z.object({ owner: z.string().regex(/^\d+$/), expires: z.coerce.number().int().positive(),
  action: actionSchema, value: z.string().max(40) });
export type ConfigSession = z.infer<typeof sessionSchema>;
export type PanelContext = { owner: string; guildId: string; channelId: string; admin: boolean };

export function configId(owner: string, action: ConfigSession["action"], value = "", now = Date.now()) {
  return `frankcfg:${owner}:${Math.floor(now / 1000) + 1200}:${action}:${value}`;
}

export function parseConfigSession(customId: string): ConfigSession {
  const [prefix, owner, expires, action, value = "", ...rest] = customId.split(":");
  if (prefix !== "frankcfg" || rest.length) throw new RangeError("Invalid settings control. Open /frank again.");
  return sessionSchema.parse({ owner, expires, action, value });
}

export function configAccess(session: ConfigSession, viewer: {
  id: string; guildId: string | null; permissions: Readonly<PermissionsBitField> | null; now?: number;
}) {
  if (!viewer.guildId || viewer.id !== session.owner) return "These settings belong to another session. Open /frank.";
  if (session.expires * 1000 <= (viewer.now ?? Date.now())) return "This panel expired. Open /frank again.";
  if (!viewer.permissions?.has(PermissionFlagsBits.ManageGuild) && session.action !== "notifications" &&
    !(session.action === "page" && session.value === "followups")) return "You need Manage Server to change Frank's settings.";
  return null;
}
