import { isUserIgnored } from "@/frank/userIgnores";
import { Events, type Typing } from "discord.js";
import { recordHumanTyping } from "@/frank/turnTaking";

export const name = "TypingStart";
export const type = Events.TypingStart;

export async function execute(typing: Typing): Promise<void> {
  if (await isUserIgnored(typing.guild?.id ?? null, typing.user.id)) return;
  if (!typing.user.bot) recordHumanTyping(typing.channel.id, typing.user.id);
}
