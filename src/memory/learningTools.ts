import { tool } from "ai";
import { z } from "zod";
import { listMemoryEvidence } from "@/database/stateStore";
import { groundedMemory, memoryProposalSchema, type MemoryProposal } from "@/memory/agentPolicy";
import { groundedName, nameProposalSchema, type NameProposal } from "@/memory/identity/learning";
import type { VisibleMessage } from "@/conversation/contextTypes";

export type MemoryLearning = { memories: MemoryProposal[]; names: NameProposal[] };
type LearningContext = { fresh: VisibleMessage[]; messages: VisibleMessage[]; people: Array<{ id: string; names: string[] }> };

export function memoryLearningTools(guildId: string, context: LearningContext) {
  const changes: MemoryLearning = { memories: [], names: [] };
  const inspected = new Set<string>();
  const tools = {
    propose_name: tool({ description: "Stage an explicitly supported name or nickname for a known Discord account.",
      inputSchema: nameProposalSchema, execute: async proposal => {
        if (changes.names.length >= 4 || !context.people.some(person => person.id === proposal.personId) ||
          !groundedName(proposal, context.fresh)) return { error: "Name must explicitly identify this account in new chat" };
        changes.names.push(proposal); return { accepted: true };
      } }),
    recall_person: tool({ description: "Inspect saved memory of a person from the supplied directory.",
      inputSchema: z.object({ personId: z.string() }), execute: async ({ personId }) => {
        if (!context.people.some(person => person.id === personId)) return { error: "Unknown person; use the directory" };
        const records = await listMemoryEvidence(guildId, "user", personId);
        inspected.add(personId);
        return records.slice(0, 30).map(record => ({ key: record.memoryKey, content: record.content,
          pinned: record.pinned, forgotten: record.suppressed, category: record.category }));
      } }),
    propose_memory: tool({ description: "Stage a grounded memory addition, update, or retirement after inspecting that person's memory.",
      inputSchema: memoryProposalSchema, execute: async proposal => {
        if (!inspected.has(proposal.personId)) return { error: "Call recall_person first" };
        if (changes.memories.length >= 8 || !proposal.sourceMessageIds.some(id => context.fresh.some(message => message.id === id)) ||
          !groundedMemory(proposal, context.messages, context.people)) return { error: "Ungrounded proposal or batch full" };
        changes.memories.push(proposal); return { accepted: true };
      } }),
  };
  return { tools, changes };
}
