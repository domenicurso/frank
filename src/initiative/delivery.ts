import { Op } from "sequelize";
import { FrankConversationLaneRecord } from "@/scheduling/store";
import { randomUUID } from "node:crypto";
import { setTimeout as pause } from "node:timers/promises";
import { client } from "@/client";
import { isDebugMessage } from "@/diagnostics/traceFormat";
import { createBurstPlanStream } from "@/character/writer";
import { getFrankGuildSettings, isFrankChannelAllowed } from "@/configuration/settings";
import { retrieveProfileMemory } from "@/memory";
import { initiativeContextKey, initiativeAllowed, initiativeSchema, notificationAllowed, withoutGeneratedMentions } from "@/initiative/policy";
import { channelInitiativeEnabled, claimInitiative, InitiativeRecord, isNotificationOptedOut, recentInitiativeAttempts } from "@/initiative/store";
import { getChannelRuntime, saveChannelRuntime } from "@/database/stateStore";
import { responsePause, relevantTypingWait } from "@/conversation/turnTaking";
import { markBurstSent } from "@/conversation/runtime";
import { isUserIgnored } from "@/configuration/ignores";
import type { ChannelRuntimeProjection } from "@/conversation/contextTypes";
import type { ResponseSnapshot } from "@/character/types";

async function stillCurrent(record: InitiativeRecord, baseline: ChannelRuntimeProjection) {
  const runtime = await getChannelRuntime(record.guildId, record.channelId);
  const attempts = await recentInitiativeAttempts(record.guildId);
  const users = runtime.visibleMessages.filter((message) => !message.fromBot).map((message) => message.authorId);
  return client.isReady() && await channelInitiativeEnabled(record.guildId, record.channelId) && await isFrankChannelAllowed(record.guildId, record.channelId) &&
    !await isUserIgnored(record.guildId, record.recipientId) &&
    await FrankConversationLaneRecord.count({ where: { guildId: record.guildId, channelId: record.channelId,
      status: { [Op.ne]: "idle" } } }) === 0 &&
    relevantTypingWait(record.channelId, users) === 0 &&
    JSON.stringify(runtime.visibleMessages) === JSON.stringify(baseline.visibleMessages) &&
    initiativeAllowed({ now: Date.now(), lastActivityAt: Date.parse(runtime.lastHumanMessageAt ?? ""),
      recentAttempts: attempts.filter((attempt) => attempt.id !== record.id).map((attempt) => attempt.attemptedAt?.getTime() ?? 0) });
}

function initiativeSnapshot(record: InitiativeRecord, runtime: ChannelRuntimeProjection): ResponseSnapshot {
  return { id: randomUUID(), guildId: record.guildId, channelId: record.channelId,
    createdAt: new Date().toISOString(), anchorMessageId: null, visibleMessages: runtime.visibleMessages,
    focusMessages: [], pendingIntent: null, memory: [], attentionDecision: { shouldRespond: true,
      reason: "continuation", targetMessageId: null, opportunismScore: 0 } };
}

export async function deliverInitiative(record: InitiativeRecord, signal: AbortSignal) {
  if (record.status !== "planned") return;
  const proposal = initiativeSchema.parse(JSON.parse(record.proposal));
  const runtime = await getChannelRuntime(record.guildId, record.channelId);
  if (proposal.kind === "requested_reminder" && !runtime.visibleMessages.some(message => message.id === proposal.sourceMessageId)) {
    await InitiativeRecord.update({ status: "cancelled" }, { where: { id: record.id, status: "planned" } });
    return;
  }
  if (!await stillCurrent(record, runtime)) return;
  if (!await claimInitiative(record.id)) return;
  const snapshot = initiativeSnapshot(record, runtime);
  snapshot.memory = await retrieveProfileMemory(record.guildId, runtime.visibleMessages, { focusUserId: record.recipientId });
  const settings = await getFrankGuildSettings(record.guildId);
  const stream = await createBurstPlanStream(snapshot, settings.maxBurstMessages, { abortSignal: signal,
    initiativeReason: JSON.stringify({ reason: proposal.reason, sourceQuote: proposal.sourceQuote,
      recipientId: proposal.recipientId, originalContextChanged: record.contextKey !== initiativeContextKey(runtime.visibleMessages) }) });
  const plan = await stream.finalPlan;
  const channel = await client.channels.fetch(record.channelId);
  if (!channel?.isTextBased() || !channel.isSendable() || plan.action !== "respond") return;
  const attempts = await recentInitiativeAttempts(record.guildId);
  const notify = notificationAllowed({ requested: proposal.notify,
    optedOut: await isNotificationOptedOut(record.guildId, record.recipientId),
    ignored: await isUserIgnored(record.guildId, record.recipientId), now: Date.now(),
    lastPingAt: Math.max(0, ...attempts.filter((attempt) => attempt.recipientId === record.recipientId && attempt.pinged)
      .map((attempt) => attempt.attemptedAt?.getTime() ?? 0)) || null });
  await sendInitiativeChunks({ record, runtime, channel, chunks: plan.chunks.map((chunk) => chunk.text), notify, signal });
}

type SendOptions = {
  record: InitiativeRecord; runtime: ChannelRuntimeProjection;
  channel: import("discord.js").SendableChannels; chunks: string[]; notify: boolean; signal: AbortSignal;
};

async function sendInitiativeChunks(options: SendOptions) {
  let baseline = options.runtime;
  let first = true;
  for (const raw of options.chunks) {
    const text = withoutGeneratedMentions(raw);
    if (!text) continue;
    await options.channel.sendTyping();
    await pause(responsePause({ text, isFirst: first, elapsedMs: 0, variation: Math.random() }), undefined,
      { signal: options.signal });
    options.signal.throwIfAborted();
    if (!await stillCurrent(options.record, baseline)) break;
    const latest = await options.channel.messages.fetch({ limit: 100 });
    if (latest.find(message => !isDebugMessage(message))?.id !== baseline.visibleMessages.at(-1)?.id) break;
    const ping = first && options.notify && !await isNotificationOptedOut(options.record.guildId, options.record.recipientId);
    // Reserve notifications before I/O so an ambiguous send cannot cause a second ping.
    if (ping) await options.record.update({ pinged: true });
    options.signal.throwIfAborted();
    const sent = await options.channel.send({ content: `${ping ? `<@${options.record.recipientId}> ` : ""}${text}`,
      allowedMentions: { parse: [], users: ping ? [options.record.recipientId] : [], repliedUser: false } });
    baseline = markBurstSent(await getChannelRuntime(options.record.guildId, options.record.channelId),
      [{ id: sent.id, text: sent.content, createdAt: sent.createdAt.toISOString() }], new Date().toISOString(), client.user?.id ?? "frank",
      client.user?.username ?? "Frank", client.user?.username ?? "frank");
    await saveChannelRuntime(baseline);
    await options.record.update({ status: "sent" });
    first = false;
  }
}
