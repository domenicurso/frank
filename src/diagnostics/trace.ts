import { client } from "@/client";
import { logError, logInfo } from "@/log";
import { getTraceSettings, type TraceSettings } from "./traceSettings";
import { traceMessage, type TraceContext, type TraceEvent } from "./traceFormat";

const queues = new Map<string, { tail: Promise<void>; pending: number }>();

function traceVisible(settings: TraceSettings, event: TraceEvent) {
  if (!settings.enabled) return false;
  if (event.kind === "input") return settings.inputs;
  if (event.kind === "output") return settings.output;
  if (event.kind === "decision") return settings.decisions;
  if (event.kind === "tool_call" || event.kind === "tool_result") return settings.tools;
  return true;
}

export function emitTrace(context: TraceContext | undefined, event: TraceEvent): void {
  if (!context || !client.isReady()) return;
  const queue = queues.get(context.channelId) ?? { tail: Promise.resolve(), pending: 0 };
  if (queue.pending >= 50) return;
  queue.pending++;
  queue.tail = queue.tail.then(async () => {
    const settings = await getTraceSettings(context.guildId);
    if (!traceVisible(settings, event)) return;
    const channel = await client.channels.fetch(settings.destination ?? context.channelId);
    if (!channel?.isTextBased() || !channel.isSendable() || !("guildId" in channel) || channel.guildId !== context.guildId) return;
    await channel.send(traceMessage(context, event));
  }).catch(error => logError("debug", "Could not send debug trace", error)).finally(() => {
    if (--queue.pending === 0) queues.delete(context.channelId);
  });
  queues.set(context.channelId, queue);
}

type ModelStep = { text: string; finishReason: string; usage?: unknown; toolCalls: Array<{ toolName: string; toolCallId: string; input: unknown }>;
  toolResults: Array<{ toolName: string; toolCallId: string; output: unknown }> };

export function traceModelStep(context: TraceContext | undefined, step: ModelStep): void {
  logInfo("model", "Model request finished", { phase: context?.phase ?? "unknown", channelId: context?.channelId,
    finishReason: step.finishReason, usage: step.usage });
  for (const call of step.toolCalls) emitTrace(context, { kind: "tool_call", label: call.toolName, data: call });
  for (const result of step.toolResults) emitTrace(context, { kind: "tool_result", label: result.toolName, data: result });
  emitTrace(context, { kind: "output", label: "Raw model output", data: { text: step.text, finishReason: step.finishReason, usage: step.usage } });
}
