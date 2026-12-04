import { identityContext, identityDirectory } from "@/memory/identity/directory";
import { referencedPeople } from "@/memory/identity/resolution";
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
    const people = await identityDirectory(guildId, visibleMessages);
    const named = referencedPeople(visibleMessages.slice(-8).map(message => message.content).join("\n"), people);
    const recentUserIds = [...new Set([...(options.focusUserId ? [options.focusUserId] : []), ...named.map(person => person.id),
      ...memoryRecipients(visibleMessages, options.focusUserId)])].slice(0, 6);
    const profiles = await listProfilesForUsers(guildId, recentUserIds);
    const byId = new Map(profiles.map((profile) => [profile.subjectId, profile]));
    const directory = identityContext(people, visibleMessages);
    return [...self, ...(directory ? [{ subject: "People directory (account ids and known names; ambiguous names may match multiple people)", summary: directory }] : []),
      ...recentUserIds.map((id) => byId.get(id)).filter((profile): profile is MemoryProfile => Boolean(profile))
      .map((profile) => ({ subject: `${profile.displayName} (${profile.subjectId})`, summary: compactProfileLines(profile).join("\n") }))];
  } catch (error) {
    logError("memory", "Could not retrieve participant profiles", error, { guildId });
    return self;
  }
}
