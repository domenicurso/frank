import { Op, type Transaction } from "sequelize";
import { z } from "zod";
import { sequelize } from "@/database";
import { archivedMessage, digestSchema, TranscriptCheckpoint, TranscriptMessage, type ChannelScope, type ConversationDigest } from "./model";
import type { VisibleMessage } from "@/conversation/contextTypes";

export async function ensureTranscript(scope: ChannelScope) {
  await TranscriptCheckpoint.bulkCreate([{ ...scope }], { ignoreDuplicates: true });
}

async function invalidateCheckpoint(scope: ChannelScope, record: TranscriptCheckpoint, transaction: Transaction) {
  await TranscriptCheckpoint.update({ version: record.version + 1, digest: null, throughAt: null, throughId: null, retainedIds: "[]" },
    { where: scope, transaction });
}

function covered(message: VisibleMessage, checkpoint: TranscriptCheckpoint) {
  return checkpoint.throughAt && (Date.parse(message.createdAt) < checkpoint.throughAt.getTime() ||
    (Date.parse(message.createdAt) === checkpoint.throughAt.getTime() && message.id <= (checkpoint.throughId ?? "")));
}

export async function archiveMessages(scope: ChannelScope, messages: VisibleMessage[]) {
  await ensureTranscript(scope);
  await sequelize.transaction(async transaction => {
    const checkpoint = await TranscriptCheckpoint.findOne({ where: scope, transaction });
    if (!checkpoint) throw new Error("Transcript checkpoint was not initialized");
    const latest = await TranscriptMessage.findOne({ where: { ...scope, deleted: false }, order: [["sentAt", "DESC"], ["messageId", "DESC"]], transaction });
    for (const input of messages) {
      const message = archivedMessage.parse(input);
      const where = { ...scope, messageId: message.id };
      const record = await TranscriptMessage.findOne({ where, transaction });
      if (record?.deleted) continue;
      const previous = record?.payload ? archivedMessage.parse(JSON.parse(record.payload)) : null;
      if (previous && Date.parse(message.lastEdit?.editedAt ?? message.createdAt) <= Date.parse(previous.lastEdit?.editedAt ?? previous.createdAt)) continue;
      await TranscriptMessage.upsert({ ...where, sentAt: new Date(message.createdAt), payload: JSON.stringify(message), deleted: false }, { transaction });
      if (covered(message, checkpoint)) await invalidateCheckpoint(scope, checkpoint, transaction);
      // Appending after the existing tail cannot change the prefix being summarized.
      else if (previous || (latest && (Date.parse(message.createdAt) < latest.sentAt.getTime() ||
        (Date.parse(message.createdAt) === latest.sentAt.getTime() && message.id < latest.messageId)))) {
        await checkpoint.increment("version", { transaction });
      }
    }
  });
}

export async function deleteArchivedMessage(scope: ChannelScope, messageId: string) {
  await ensureTranscript(scope);
  await sequelize.transaction(async transaction => {
    const checkpoint = await TranscriptCheckpoint.findOne({ where: scope, transaction });
    if (!checkpoint) throw new Error("Transcript checkpoint was not initialized");
    await TranscriptMessage.upsert({ ...scope, messageId, sentAt: new Date(), payload: null, deleted: true }, { transaction });
    await invalidateCheckpoint(scope, checkpoint, transaction);
  });
}

export async function loadTranscript(scope: ChannelScope, requiredIds: string[] = []) {
  await ensureTranscript(scope);
  const record = await TranscriptCheckpoint.findOne({ where: scope });
  if (!record) throw new Error("Transcript checkpoint was not initialized");
  const retainedIds = [...z.array(z.string()).parse(JSON.parse(record.retainedIds)), ...requiredIds];
  const after = record.throughAt ? { [Op.or]: [{ sentAt: { [Op.gt]: record.throughAt } },
    { sentAt: record.throughAt, messageId: { [Op.gt]: record.throughId } }, { messageId: { [Op.in]: retainedIds } }] } : {};
  const rows = await TranscriptMessage.findAll({ where: { ...scope, deleted: false, ...after }, order: [["sentAt", "ASC"], ["messageId", "ASC"]] });
  return { version: record.version, digest: record.digest ? digestSchema.parse(JSON.parse(record.digest)) : null,
    messages: await withReplyParents(scope, rows.flatMap(row => row.payload ? [archivedMessage.parse(JSON.parse(row.payload))] : []), requiredIds) };
}

export async function commitDigest(scope: ChannelScope, version: number, update: {
  through: VisibleMessage; digest: ConversationDigest; retainedIds: string[];
}) {
  const [changed] = await TranscriptCheckpoint.update({ version: version + 1, throughAt: new Date(update.through.createdAt),
    throughId: update.through.id, digest: JSON.stringify(digestSchema.parse(update.digest)), retainedIds: JSON.stringify(update.retainedIds) },
  { where: { ...scope, version } });
  return changed === 1;
}


async function withReplyParents(scope: ChannelScope, messages: VisibleMessage[], requiredIds: string[]) {
  const known = new Map(messages.map(message => [message.id, message]));
  const needed = new Set(requiredIds);
  const visited = new Set<string>();
  while (true) {
    for (const id of needed) {
      const parent = known.get(id)?.replyToMessageId;
      if (parent) needed.add(parent);
    }
    const missing = [...needed].filter(id => !known.has(id) && !visited.has(id));
    if (!missing.length) break;
    for (const id of missing) visited.add(id);
    const rows = await TranscriptMessage.findAll({ where: { ...scope, deleted: false, messageId: { [Op.in]: missing } } });
    for (const row of rows) if (row.payload) known.set(row.messageId, archivedMessage.parse(JSON.parse(row.payload)));
  }
  return [...known.values()].sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt) || a.id.localeCompare(b.id));
}
