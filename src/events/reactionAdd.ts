import { isUserIgnored } from "@/configuration/ignores";
import { ingestReactionAdd } from "@/conversation/ingress";
import { Events, MessageReaction, User } from "discord.js";
import type { PartialMessageReaction, PartialUser } from "discord.js";

export const name = "ReactionAdd";
export const type = Events.MessageReactionAdd;

export async function execute(
  reaction: MessageReaction | PartialMessageReaction,
  user: User | PartialUser,
) {
  if (await isUserIgnored(reaction.message.guildId, user.id)) return;
  await ingestReactionAdd(reaction, user);
}
