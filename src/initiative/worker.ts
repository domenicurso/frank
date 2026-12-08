import { Op } from "sequelize";
import { client } from "@/client";
import { isFrankChannelAllowed } from "@/configuration/settings";
import { deliverInitiative } from "@/initiative/delivery";
import { proposeInitiative } from "@/initiative/planner";
import { initiativeContextKey } from "@/initiative/policy";
import { channelInitiativeEnabled, InitiativeRecord, recentInitiativeAttempts, saveInitiative } from "@/initiative/store";
import { FrankChannelRuntimeRecord, getChannelRuntime } from "@/database/stateStore";
import { isUserIgnored } from "@/configuration/ignores";
import { enqueueLearningMessages } from "@/memory/scheduling";
import { logError } from "@/log";

let timer: ReturnType<typeof setInterval> | null = null;
let controller: AbortController | null = null;
let inflight: Promise<void> | null = null;

export function startInitiativeWorker() {
  if (timer) return;
  timer = setInterval(() => {
    if (inflight || !client.isReady()) return;
    controller = new AbortController();
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(60_000)]);
    inflight = tick(signal).catch((error: unknown) => logError("initiative", "Initiative check failed", error))
      .finally(() => { inflight = null; controller = null; });
  }, 60_000);
  timer.unref();
}

export async function stopInitiativeWorker() {
  if (timer) clearInterval(timer);
  timer = null;
  controller?.abort();
  await inflight;
}

async function tick(signal: AbortSignal) {
  const due = await InitiativeRecord.findAll({ where: { status: "planned", dueAt: { [Op.lte]: new Date() } },
    order: [["dueAt", "ASC"]], limit: 10 });
  for (const record of due) {
    signal.throwIfAborted();
    const hour = Number(new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", hour: "numeric", hourCycle: "h23" }).format(new Date()));
    if (hour < 10 || hour >= 22) continue;
    if (Date.now() - record.dueAt.getTime() > 86400_000) { await record.update({ status: "cancelled" }); continue; }
    try {
      await deliverInitiative(record, signal);
      if (record.status === "sent") {
        const scope = { guildId: record.guildId, channelId: record.channelId };
        await enqueueLearningMessages(scope, (await getChannelRuntime(scope.guildId, scope.channelId)).visibleMessages);
      }
    }
    catch (error) { logError("initiative", "Follow-up failed; it will not be resent", error, { id: record.id }); }
  }
  if (!process.env.OPENROUTER_API_KEY) return;
  await planRecentChannel(signal);
}

async function planRecentChannel(signal: AbortSignal) {
  const channels = await FrankChannelRuntimeRecord.findAll({ order: [["updatedAt", "DESC"]], limit: 20 });
  for (const channel of channels) {
    signal.throwIfAborted();
    const runtime = await getChannelRuntime(channel.guildId, channel.channelId);
    const lastHuman = runtime.visibleMessages.findLast((message) => !message.fromBot);
    const age = Date.now() - Date.parse(runtime.lastHumanMessageAt ?? "");
    if (!lastHuman || !Number.isFinite(age) || age < 5 * 60_000 || age > 86400_000 ||
      !runtime.visibleMessages.some((message) => message.fromBot && message.authorId === client.user?.id)) continue;
    if (!await channelInitiativeEnabled(channel.guildId, channel.channelId) ||
      !await isFrankChannelAllowed(channel.guildId, channel.channelId) ||
      await isUserIgnored(channel.guildId, lastHuman.authorId)) continue;
    if (await InitiativeRecord.findOne({ where: { guildId: channel.guildId, channelId: channel.channelId,
      sourceId: lastHuman.id } })) continue;
    const attempts = await recentInitiativeAttempts(channel.guildId);
    if (attempts.length >= 2) continue;
    // Record the assessment first: a restart or provider failure must not repeatedly bill the same chat.
    await saveInitiative({ guildId: channel.guildId, channelId: channel.channelId,
      sourceId: lastHuman.id, contextKey: initiativeContextKey(runtime.visibleMessages), activityAt: new Date(runtime.lastHumanMessageAt ?? lastHuman.createdAt), proposal: null });
    const proposal = await proposeInitiative(runtime, signal);
    if (proposal && !await isUserIgnored(channel.guildId, proposal.recipientId)) {
      await InitiativeRecord.update({ proposal: JSON.stringify(proposal), recipientId: proposal.recipientId,
        dueAt: new Date(proposal.dueAt), status: "planned" }, { where: { guildId: channel.guildId,
        channelId: channel.channelId, sourceId: lastHuman.id } });
    }
    return;
  }
}
