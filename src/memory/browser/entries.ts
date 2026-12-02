import { ActionRowBuilder, ButtonBuilder, ContainerBuilder, StringSelectMenuBuilder, TextDisplayBuilder, escapeMarkdown } from "discord.js";
import type { MemoryEvidence } from "@/memory/types";
import { memoryButton, filterPicker } from "./controls";
import { memoryId, type BrowserSession } from "./session";

export function pagedMemories(items: MemoryEvidence[], session: BrowserSession) {
  const filtered = items.filter(item => session.filter === "x" || item.suppressed === (session.filter === "h"));
  const pages = Math.max(1, Math.ceil(filtered.length / 8));
  const page = Math.min(session.page, pages - 1);
  return { page, pages, total: filtered.length, entries: filtered.slice(page * 8, page * 8 + 8) };
}

export function entryList(container: ContainerBuilder, session: BrowserSession, items: MemoryEvidence[]) {
  const result = pagedMemories(items, session);
  const state = { ...session, page: result.page };
  container.addActionRowComponents(filterPicker(state));
  const lines = result.entries.map(item => `**#${item.id} · ${item.category.replaceAll("_", " ")}**${item.pinned ? " · pinned" : ""}${item.suppressed ? " · forgotten" : ""}\n${escapeMarkdown(item.content.slice(0, 170))}`);
  container.addTextDisplayComponents(new TextDisplayBuilder().setContent(lines.join("\n\n") || "No memories match this filter."));
  if (result.entries.length) container.addActionRowComponents(new ActionRowBuilder<StringSelectMenuBuilder>()
    .addComponents(new StringSelectMenuBuilder().setCustomId(memoryId(state, { action: "select" }))
      .setPlaceholder("Inspect or edit a memory").addOptions(result.entries.map(item => ({
        label: `#${item.id} ${item.content}`.slice(0, 100), value: item.id,
        description: `${item.category}${item.pinned ? " · pinned" : ""}${item.suppressed ? " · forgotten" : ""}`,
      })))));
  container.addTextDisplayComponents(new TextDisplayBuilder().setContent(`Page ${result.page + 1} of ${result.pages} · ${result.total} memories`))
    .addActionRowComponents(new ActionRowBuilder<ButtonBuilder>().addComponents(
      memoryButton(state, "prev", "Previous", result.page === 0), memoryButton(state, "next", "Next", result.page === result.pages - 1)));
}

export function entryDetail(container: ContainerBuilder, session: BrowserSession, item: MemoryEvidence) {
  container.addTextDisplayComponents(new TextDisplayBuilder().setContent(`### Memory #${item.id}\n${escapeMarkdown(item.content)}\n\n**Category:** ${item.category.replaceAll("_", " ")}\n**Status:** ${item.suppressed ? "forgotten (excluded from retrieval)" : "active"}${item.pinned ? " · pinned" : ""}\n**Last observed:** <t:${Math.floor(Date.parse(item.lastObservedAt) / 1000)}:f>\n**Origin:** ${item.key.startsWith("manual:") ? "manually inserted" : item.sourceEventId ? "learned from chat" : "saved memory"}`))
    .addActionRowComponents(new ActionRowBuilder<ButtonBuilder>().addComponents(
      memoryButton(session, "edit", "Correct"), memoryButton(session, item.pinned ? "unpin" : "pin", item.pinned ? "Unpin" : "Pin"),
      memoryButton(session, item.suppressed ? "restore" : "hide", item.suppressed ? "Restore" : "Forget")));
}
