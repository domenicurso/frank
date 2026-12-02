import { getGuildConfig } from "@/database";
import { FRANK_MAX_BURST_MESSAGES } from "@/runtime/limits";
import type { FrankGuildSettings } from "@/configuration/types";
import { parseJson } from "@/database/json";

function clampInt(value: number, min: number, max: number) {
  return Math.max(min, Math.min(max, Math.round(value)));
}

export async function getFrankGuildSettings(
  guildId: string,
): Promise<FrankGuildSettings> {
  const config = await getGuildConfig(guildId);

  return {
    enabled: true,
    attentionMode:
      config?.attentionMode === "opportunistic" && config?.opportunismLevel !== 0
        ? "opportunistic"
        : "conversation-aware",
    // Preserve the legacy zero/off setting; positive historical values were all equivalent.
    opportunismLevel: config?.attentionMode === "opportunistic" && config?.opportunismLevel !== 0 ? 1 : 0,
    reactionsEnabled: config?.reactionsEnabled ?? true,
    burstResponsesEnabled: config?.burstResponsesEnabled ?? true,
    maxBurstMessages: clampInt(
      config?.maxBurstMessages ?? FRANK_MAX_BURST_MESSAGES,
      1,
      FRANK_MAX_BURST_MESSAGES,
    ),
    cooldownSeconds: clampInt(config?.cooldownDuration ?? 30, 0, 600),
    allowedMentions: config?.allowedMentions ?? true,
    allowedReplies: config?.allowedReplies ?? true,
  };
}

export async function isFrankChannelAllowed(
  guildId: string,
  channelId: string,
): Promise<boolean> {
  const config = await getGuildConfig(guildId);
  if (!config) return true;

  const whitelistedChannels = parseJson<string[]>(
    config.whitelistedChannels,
    [],
  );
  const blacklistedChannels = parseJson<string[]>(
    config.blacklistedChannels,
    [],
  );

  if (whitelistedChannels.length > 0) {
    return whitelistedChannels.includes(channelId);
  }

  return !blacklistedChannels.includes(channelId);
}
