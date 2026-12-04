import { namesSection } from "./names";
import { ContainerBuilder, MessageFlags, TextDisplayBuilder, escapeMarkdown, type InteractionEditReplyOptions } from "discord.js";
import { client } from "@/client";
import { getMemoryProfile, listMemoryEvidence } from "@/database/stateStore";
import { ensureSelfProfile } from "@/memory/self";
import { storedMemoryEvidence } from "@/memory/profiles";
import { browserNavigation, personPicker } from "./controls";
import { entryDetail, entryList } from "./entries";
import type { BrowserSession } from "./session";

export async function memoryDisplayName(target: string) {
  const user = await client.users.fetch(target).catch(() => null);
  return user?.displayName ?? target;
}

export async function renderMemoryBrowser(guildId: string, session: BrowserSession, options: { profile?: boolean; notice?: string } = {}) {
  const name = await memoryDisplayName(session.target);
  if (session.target === client.user?.id) await ensureSelfProfile(guildId, { id: session.target, displayName: name });
  const items = (await listMemoryEvidence(guildId, "user", session.target)).map(storedMemoryEvidence);
  const container = new ContainerBuilder().setAccentColor(0x527e70).addTextDisplayComponents(new TextDisplayBuilder()
    .setContent(`## Memory · ${escapeMarkdown(name)}\nOnly you can see this panel. Changes apply to this server.`))
    .addActionRowComponents(personPicker(session)).addActionRowComponents(browserNavigation(session));
  if (options.notice) container.addTextDisplayComponents(new TextDisplayBuilder().setContent(options.notice));
  if (options.profile) {
    container.addTextDisplayComponents(new TextDisplayBuilder().setContent(await namesSection(guildId, session.target)));
    const profile = await getMemoryProfile(guildId, "user", session.target);
    const text = profile ? `${profile.summary}\n\n${Object.entries(profile.profile).filter(([, values]) => values.length)
      .map(([key, values]) => `**${key.replaceAll("_", " ")}**\n${values.join("\n")}`).join("\n\n")}` :
      "No profile yet. Add a memory here, or let Frank learn from conversation.";
    container.addTextDisplayComponents(new TextDisplayBuilder().setContent(text.slice(0, 3500)));
  } else if (session.row) {
    const item = items.find(item => item.id === session.row);
    if (!item) throw new RangeError("This memory no longer exists for the selected person. Open /memory again.");
    entryDetail(container, session, item);
  } else entryList(container, session, items);
  return { flags: MessageFlags.IsComponentsV2, components: [container], allowedMentions: { parse: [] } } satisfies InteractionEditReplyOptions;
}
