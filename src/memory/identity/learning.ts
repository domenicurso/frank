import { z } from "zod";
import { containsPersonName } from "./resolution";
import { addLearnedAlias } from "./store";
import type { VisibleMessage } from "@/conversation/contextTypes";

export const nameProposalSchema = z.object({ personId: z.string(), name: z.string().trim().min(2).max(60), sourceMessageId: z.string() });
export type NameProposal = z.infer<typeof nameProposalSchema>;

export function groundedName(proposal: NameProposal, messages: VisibleMessage[]): boolean {
  const message = messages.find(message => message.id === proposal.sourceMessageId);
  if (!message || message.fromBot || !containsPersonName(message.content, proposal.name)) return false;
  const selfIntroduction = message.authorId === proposal.personId &&
    ["my name is", "my name's", "call me", "i go by", "i am", "i'm", "im"].some(prefix =>
      containsPersonName(message.content, `${prefix} ${proposal.name}`));
  const escaped = proposal.name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const mention = `<@!?${proposal.personId.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}>`;
  const explicitLink = message.mentionedUsers?.some(person => person.id === proposal.personId) &&
    new RegExp(`(?:${mention}\\s*(?:is|aka|is called|=)\\s*${escaped}(?=$|[^\\p{L}\\p{N}_])|(?:^|[^\\p{L}\\p{N}_])${escaped}\\s*(?:is|aka|=)\\s*${mention})`, "iu").test(message.content);
  return selfIntroduction || !!explicitLink;
}

export async function learnPersonName(guildId: string, proposal: NameProposal, messages: VisibleMessage[]) {
  if (!groundedName(proposal, messages)) return;
  await addLearnedAlias(guildId, proposal.personId, { name: proposal.name, sourceMessageId: proposal.sourceMessageId });
}
