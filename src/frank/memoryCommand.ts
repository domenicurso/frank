import { GREEN, RED } from "@/constants";
import { refreshSubjectProfile } from "@/frank/memory";
import { memoryEvidenceView, memoryProfileView } from "@/frank/memoryCommandViews";
import { appendFrankEvent, correctMemoryEvidence, setMemoryEvidenceState } from "@/frank/store";
import { createEmbed } from "@/utils/embeds";
import type { ChatInputCommandInteraction, InteractionEditReplyOptions } from "discord.js";

export async function runMemoryCommand(interaction: ChatInputCommandInteraction): Promise<InteractionEditReplyOptions> {
  const guildId = interaction.guildId;
  if (!guildId) throw new Error("Memory commands require a guild");
  const subcommand = interaction.options.getSubcommand();
  if (subcommand === "profile" || subcommand === "evidence") {
    const user = interaction.options.getUser("user", true);
    return subcommand === "profile" ? memoryProfileView(guildId, user) : memoryEvidenceView(guildId, user);
  }
  const evidenceId = interaction.options.getString("evidence_id", true);
  const content = subcommand === "correct" ? interaction.options.getString("content", true) : null;
  const evidence = content !== null ? await correctMemoryEvidence(evidenceId, content) :
    await setMemoryEvidenceState(evidenceId, subcommand === "pin" ? "pin" : "suppress");
  if (!evidence) return { embeds: [createEmbed(RED, "Not Found", "Evidence row not found.")] };
  await refreshSubjectProfile(guildId, evidence.subjectType, evidence.subjectId);
  await appendFrankEvent({
    type: "memory_corrected", eventKey: `memory_corrected:${evidence.id}:${Date.now()}`,
    guildId, subjectType: evidence.subjectType, subjectId: evidence.subjectId,
    evidenceId, action: subcommand === "pin" ? "pin" : subcommand === "correct" ? "correct" : "forget",
    createdAt: new Date().toISOString(),
  });
  return { embeds: [content !== null ?
    createEmbed(GREEN, "Memory Corrected", `Evidence row ${evidenceId} now says:\n${content}`) :
    createEmbed(GREEN, "Memory Updated", `Evidence row ${evidenceId} was ${subcommand === "pin" ? "pinned" : "suppressed"}.`)] };
}
