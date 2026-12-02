import { GREEN, YELLOW } from "@/constants";
import { client } from "@/client";
import { learnSelfMemoryFromChannel } from "@/frank/selfMemory";
import { getProfileForCommand } from "@/frank/memory";
import { listMemoryEvidence } from "@/frank/store";
import { createEmbed } from "@/utils/embeds";
import type { User } from "discord.js";

export async function memoryProfileView(guildId: string, user: User, channelId?: string | null) {
  if (client.user?.id === user.id && channelId) {
    await learnSelfMemoryFromChannel({ guildId, channelId, identity: user });
  }
  const profile = await getProfileForCommand(guildId, "user", user.id);
  if (!profile) return { embeds: [createEmbed(YELLOW, "No Profile Yet",
    `Frank does not have a profile for ${user.username} yet.`)] };
  const sections = Object.entries(profile.profile)
    .filter(([, values]) => values.length > 0)
    .map(([section, values]) => `**${section}**\n${values.join("\n")}`).join("\n\n");
  return { embeds: [createEmbed(GREEN, `Profile: ${profile.displayName}`,
    `${profile.summary}\n\n${sections}`.slice(0, 4000))] };
}

export async function memoryEvidenceView(guildId: string, user: User) {
  const evidence = await listMemoryEvidence(guildId, "user", user.id);
  const lines = evidence.slice(0, 10).map((item) => {
    const flags = [item.pinned ? "pinned" : null, item.suppressed ? "suppressed" : null].filter(Boolean).join(", ");
    return `#${item.id} [${item.category}] ${item.content}${flags ? ` (${flags})` : ""}`;
  });
  return { embeds: [createEmbed(GREEN, `Evidence: ${user.username}`,
    lines.length > 0 ? lines.join("\n") : "No evidence rows yet.")] };
}
