import { tool } from "ai";
import { Op } from "sequelize";
import { z } from "zod";
import { archivedMessage, TranscriptMessage, type ChannelScope } from "./model";

export async function recallConversation(scope: ChannelScope, request: { query: string; messageId?: string }) {
  const terms = request.query.toLocaleLowerCase().match(/[\p{L}\p{N}_]{2,}/gu) ?? [];
  if (!request.messageId && !terms.length) return [];
  const rows = await TranscriptMessage.findAll({ where: { ...scope, deleted: false,
    ...(request.messageId ? { messageId: request.messageId } : { [Op.and]: terms.slice(0, 6).map(term => ({ payload: { [Op.like]: `%${term}%` } })) }) },
    order: [["sentAt", "DESC"], ["messageId", "DESC"]], limit: 6 });
  return rows.flatMap(row => row.payload ? [archivedMessage.parse(JSON.parse(row.payload))] : [])
    .reverse().map(({ id, authorId, authorName, content, createdAt, replyToMessageId }) =>
      ({ id, authorId, authorName, content, createdAt, replyToMessageId }));
}

export function conversationRecallTool(scope: ChannelScope) {
  let reads = 0;
  return tool({ description: "Search this channel's original archived conversation for exact wording, older exchanges, or a cited message ID. Query concrete topic words; an empty result means nothing matched. Search silently.",
    inputSchema: z.object({ query: z.string().trim().max(160), messageId: z.string().optional() }),
    execute: async request => ++reads > 2 ? { error: "Conversation recall limit reached" } : { messages: await recallConversation(scope, request) } });
}
