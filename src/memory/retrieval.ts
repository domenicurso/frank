import { memoryRecipients } from "@/memory/people";
import { client } from "@/client";
import { logError } from "@/log";
import { retrieveSelfMemory } from "@/memory/self";
import { compactProfileLines } from "@/memory/profile";
import { listProfilesForUsers } from "@/database/stateStore";
import type { MemoryProfile } from "@/memory/types";
import type { VisibleMessage } from "@/conversation/contextTypes";

export async function retrieveProfileMemory(guildId: string, visibleMessages: VisibleMessage[],
  options: { focusUserId?: string | null } = {}) {
  const self = client.user ? await retrieveSelfMemory(guildId, client.user) : [];
  try {
    const recentUserIds = memoryRecipients(visibleMessages, options.focusUserId);
    const profiles = await listProfilesForUsers(guildId, recentUserIds);
    const byId = new Map(profiles.map((profile) => [profile.subjectId, profile]));
    return [...self, ...recentUserIds.map((id) => byId.get(id)).filter((profile): profile is MemoryProfile => Boolean(profile))
      .map((profile) => ({ subject: `${profile.displayName} (${profile.subjectId})`, summary: compactProfileLines(profile).join("\n") }))];
  } catch (error) {
    logError("memory", "Could not retrieve participant profiles", error, { guildId });
    return self;
  }
}
