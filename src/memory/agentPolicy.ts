import { z } from "zod";
import { memoryPeople } from "@/memory/people";
import type { VisibleMessage } from "@/conversation/contextTypes";

export const memoryProposalSchema = z.object({
  personId: z.string(), key: z.string().min(1).max(64),
  category: z.enum(["identity", "preferences", "projects", "relationships", "habits", "goals", "recent_arc"]),
  content: z.string().trim().min(1).max(350), sourceMessageIds: z.array(z.string()).min(1).max(4),
  action: z.enum(["remember", "retire"]),
});
export type MemoryProposal = z.infer<typeof memoryProposalSchema>;

export function groundedMemory(proposal: MemoryProposal, messages: VisibleMessage[]) {
  const person = memoryPeople(messages).find(person => person.id === proposal.personId);
  if (!person) return null;
  const sources = proposal.sourceMessageIds.map(id => messages.find(message => message.id === id));
  if (sources.some(message => !message || message.fromBot)) return null;
  const identified = sources.some(message => message && (message.authorId === person.id ||
    message.mentionedUsers?.some(mentioned => mentioned.id === person.id) ||
    person.names.some(name => name.length >= 3 && containsName(message.content, name) &&
      memoryPeople(messages).filter(other => other.names.some(alias => alias.toLowerCase() === name.toLowerCase())).length === 1)));
  if (!identified) return null;
  const observedAt = sources.reduce((latest, message) => Math.max(latest, Date.parse(message?.lastEdit?.editedAt ?? message?.createdAt ?? "")), 0);
  return Number.isFinite(observedAt) ? { person, observedAt } : null;
}

function containsName(content: string, name: string) {
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`(?:^|[^\\p{L}\\p{N}_])${escaped}(?=$|[^\\p{L}\\p{N}_])`, "iu").test(content);
}
