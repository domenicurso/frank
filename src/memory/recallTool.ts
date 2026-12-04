import { tool } from "ai";
import { z } from "zod";
import { recallMemory } from "@/memory/recall";

export function memoryRecallTool(guildId: string) {
  let reads = 0;
  return tool({ description: "Look up older saved facts, events, preferences, or relationships in this server. Use known account ids to narrow a person; query concrete topic words. Search silently before answering; an empty result means no matching saved evidence.",
    inputSchema: z.object({ query: z.string().trim().max(160), personId: z.string().optional() }),
    execute: async request => {
      if (++reads > 2) return { error: "Recall limit reached for this turn" };
      return { memories: await recallMemory(guildId, request) };
    } });
}
