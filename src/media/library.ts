import { Op } from "sequelize";
import { z } from "zod";
import { FrankEventRecord } from "@/database/stateStore";
import { collectSharedGifs, type SharedGif } from "@/media/sharedGifs";
import type { ResponseSnapshot } from "@/character/types";
import type { VisibleMessage } from "@/conversation/contextTypes";

const archivedGifMessage = z.object({
  messageId: z.string(), authorId: z.string(), authorName: z.string(),
  authorUsername: z.string().optional(), content: z.string(), createdAt: z.string(),
  attachments: z.array(z.object({ name: z.string(), url: z.string(), contentType: z.string().default("unknown") })),
});

function decodeArchivedMessage(payload: string): VisibleMessage | null {
  try {
    const value = archivedGifMessage.parse(JSON.parse(payload));
    return { ...value, id: value.messageId, authorUsername: value.authorUsername ?? value.authorName,
      mentionsBot: false, fromBot: false, replyToMessageId: null };
  } catch (error) {
    if (error instanceof SyntaxError || error instanceof z.ZodError) return null;
    throw error;
  }
}

export async function retrieveArchivedGifs(snapshot: ResponseSnapshot): Promise<SharedGif[]> {
  if (!FrankEventRecord.sequelize) return [];
  const terms = [...new Set((snapshot.focusMessages ?? []).flatMap((message) =>
    message.content.toLowerCase().match(/[a-z]{4,}/g) ?? []))].slice(-6);
  const scope = { guildId: snapshot.guildId, channelId: snapshot.channelId, eventType: "message_create" };
  const gifPayload = { [Op.or]: ["tenor.com/", "giphy.com/", "klipy.com/", ".gif"]
    .map((host) => ({ payload: { [Op.like]: `%${host}%` } })) };
  const recent = await FrankEventRecord.findAll({
    where: { ...scope, ...gifPayload }, order: [["eventTimestamp", "DESC"]], limit: 20,
  });
  const relevant = terms.length ? await FrankEventRecord.findAll({
    where: { ...scope, [Op.and]: [gifPayload, { [Op.or]: terms.map((term) =>
      ({ payload: { [Op.like]: `%${term}%` } })) }] },
    order: [["eventTimestamp", "DESC"]], limit: 40,
  }) : [];
  const messages = [...recent.reverse(), ...relevant.reverse()]
    .map((record) => decodeArchivedMessage(record.payload))
    .filter((message): message is VisibleMessage => message !== null);
  return collectSharedGifs({ ...snapshot, visibleMessages: messages, focusMessages: [] });
}
