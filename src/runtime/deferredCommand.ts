import { MessageFlags, type InteractionEditReplyOptions } from "discord.js";

type DeferredInteraction = {
  deferReply(options: { flags: typeof MessageFlags.Ephemeral }): Promise<unknown>;
  editReply(options: InteractionEditReplyOptions): Promise<unknown>;
};

export async function executeDeferredCommand(
  interaction: DeferredInteraction, task: () => Promise<InteractionEditReplyOptions>,
): Promise<void> {
  // Discord needs an acknowledgement before slow database or model work starts.
  await interaction.deferReply({ flags: MessageFlags.Ephemeral });
  const response = await task();
  await interaction.editReply(response);
}
