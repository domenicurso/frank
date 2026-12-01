import { RED } from "@/constants";
import { runMemoryCommand } from "@/frank/memoryCommand";
import { executeDeferredCommand } from "@/runtime/deferredCommand";
import { createEmbed } from "@/utils/embeds";
import {
  ChatInputCommandInteraction,
  MessageFlags,
  PermissionFlagsBits,
  SlashCommandBuilder,
} from "discord.js";

export const name = "Memory";

export const definition = new SlashCommandBuilder()
  .setName("memory")
  .setDescription("Inspect and correct Frank's memory profiles")
  .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
  .addSubcommand((subcommand) => subcommand
    .setName("insert")
    .setDescription("Add a pinned memory about a user")
    .addUserOption((option) => option.setName("user").setDescription("User to remember").setRequired(true))
    .addStringOption((option) => option.setName("content").setDescription("What Frank should remember")
      .setMinLength(1).setMaxLength(1000).setRequired(true)))
  .addSubcommand((subcommand) =>
    subcommand
      .setName("profile")
      .setDescription("Show Frank's memory profile for a user")
      .addUserOption((option) =>
        option
          .setName("user")
          .setDescription("User to inspect")
          .setRequired(true),
      ),
  )
  .addSubcommand((subcommand) =>
    subcommand
      .setName("evidence")
      .setDescription("Show evidence rows for a user")
      .addUserOption((option) =>
        option
          .setName("user")
          .setDescription("User to inspect")
          .setRequired(true),
      ),
  )
  .addSubcommand((subcommand) =>
    subcommand
      .setName("pin")
      .setDescription("Pin a memory evidence row")
      .addStringOption((option) =>
        option
          .setName("evidence_id")
          .setDescription("Evidence row id")
          .setRequired(true),
      ),
  )
  .addSubcommand((subcommand) =>
    subcommand
      .setName("forget")
      .setDescription("Suppress a memory evidence row")
      .addStringOption((option) =>
        option
          .setName("evidence_id")
          .setDescription("Evidence row id")
          .setRequired(true),
      ),
  )
  .addSubcommand((subcommand) =>
    subcommand
      .setName("correct")
      .setDescription("Correct a memory evidence row")
      .addStringOption((option) =>
        option
          .setName("evidence_id")
          .setDescription("Evidence row id")
          .setRequired(true),
      )
      .addStringOption((option) =>
        option
          .setName("content")
          .setDescription("Replacement content")
          .setRequired(true),
      ),
  );

export async function execute(interaction: ChatInputCommandInteraction) {
  if (!interaction.guild) {
    await interaction.reply({
      embeds: [createEmbed(RED, "Guild Only", "Use this command in a server.")],
      flags: MessageFlags.Ephemeral,
    });
    return;
  }

  if (!interaction.memberPermissions?.has(PermissionFlagsBits.ManageGuild)) {
    await interaction.reply({
      embeds: [
        createEmbed(
          RED,
          "Insufficient Permissions",
          "You need Manage Server to operate Frank memory.",
        ),
      ],
      flags: MessageFlags.Ephemeral,
    });
    return;
  }

  await executeDeferredCommand(interaction, () => runMemoryCommand(interaction));
}
