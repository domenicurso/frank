import { applyDebugAction } from "./debug";
import { z } from "zod";
import { updateGuildConfig } from "@/database";
import { FRANK_MAX_BURST_MESSAGES } from "@/runtime/limits";
import { removeUserIgnore, setUserIgnore, ignoreExpiry } from "@/configuration/ignores";
import { setChannelInitiative, setInitiativeNotifications } from "@/initiative/store";
import { pageSchema, type ConfigSession, type PanelContext, type ConfigPage } from "@/configuration/session";

const userId = z.string().regex(/^\d{17,20}$/);
const bool = z.enum(["true", "false"]).transform((value) => value === "true");
const channelIds = z.array(userId).max(25);

async function saveSettings(guildId: string, updates: Parameters<typeof updateGuildConfig>[1]) {
  if (!await updateGuildConfig(guildId, updates)) throw new Error("Could not save settings. Try again.");
}

export async function applyConfigAction(context: PanelContext, session: ConfigSession, values: string[]) {
  const value = values[0] ?? session.value;
  if (session.action.startsWith("debug_")) return applyDebugAction(context.guildId, session, value);
  const result: { page: ConfigPage; person?: string; notice?: string } = { page: "conversation" };
  switch (session.action) {
    case "page": return { page: pageSchema.parse(value) };
    case "attention": case "mentions": case "replies": case "reactions": case "cap": case "cooldown": case "cooldown_save":
      await updateConversation(context.guildId, session.action, value);
      break;
    case "allow": case "deny": {
      const ids = channelIds.parse(values);
      const key = session.action === "allow" ? "whitelistedChannels" : "blacklistedChannels";
      await saveSettings(context.guildId, { [key]: ids.length ? JSON.stringify(ids) : null,
        ...(ids.length ? { [session.action === "allow" ? "blacklistedChannels" : "whitelistedChannels"]: null } : {}) });
      result.page = "channels";
      break;
    }
    case "clear_channels":
      await saveSettings(context.guildId, { whitelistedChannels: null, blacklistedChannels: null });
      result.page = "channels";
      break;
    case "person": return { page: "people" as const, person: userId.parse(value) };
    case "ignore": case "ignore_save": case "unignore":
      return updateIgnore(context, session, values);
    case "initiative":
      await setChannelInitiative(context.guildId, context.channelId, bool.parse(value));
      result.page = "followups";
      break;
    case "notifications":
      await setInitiativeNotifications(context.guildId, context.owner, bool.parse(value));
      result.page = "followups";
      break;
    default: throw new RangeError("This control needs a form. Open /frank again.");
  }
  return { ...result, notice: "Saved." };
}

async function updateIgnore(context: PanelContext, session: ConfigSession, values: string[]) {
  const [target, preset] = session.value.split(",");
  const person = userId.parse(target);
  if (session.action === "unignore") await removeUserIgnore(context.guildId, person);
  else {
    const duration = session.action === "ignore_save" ? values[0]?.trim() : preset;
    await setUserIgnore(context.guildId, person, ignoreExpiry(!duration || duration === "forever" ? null : duration));
  }
  return { page: "people" as const, person, notice: session.action === "unignore" ? "Ignore removed." : "Ignore saved." };
}

async function updateConversation(guildId: string, action: ConfigSession["action"], value: string) {
  switch (action) {
    case "attention": {
      const mode = z.enum(["conversation-aware", "opportunistic"]).parse(value);
      await saveSettings(guildId, { attentionMode: mode, opportunismLevel: mode === "opportunistic" ? 1 : 0 });
      break;
    }
    case "mentions": case "replies": case "reactions": {
      const key = { mentions: "allowedMentions", replies: "allowedReplies", reactions: "reactionsEnabled" } as const;
      await saveSettings(guildId, { [key[action]]: bool.parse(value) });
      break;
    }
    case "cap": {
      const count = z.coerce.number().int().min(1).max(FRANK_MAX_BURST_MESSAGES).parse(value);
      await saveSettings(guildId, { maxBurstMessages: count, burstResponsesEnabled: count > 1 });
      break;
    }
    case "cooldown": case "cooldown_save":
      await saveSettings(guildId, { cooldownDuration: z.coerce.number().int().min(0).max(600).parse(value) });
      break;
    default: throw new RangeError("Unknown conversation setting.");
  }
}
