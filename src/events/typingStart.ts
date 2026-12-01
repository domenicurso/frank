import { Events, type Typing } from "discord.js";
import { recordHumanTyping } from "@/frank/turnTaking";

export const name = "TypingStart";
export const type = Events.TypingStart;

export function execute(typing: Typing): void {
  if (!typing.user.bot) recordHumanTyping(typing.channel.id, typing.user.id);
}
