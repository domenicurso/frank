import { isDebugMessage } from "@/diagnostics/traceFormat";
import { client } from "@/client";
import type { Message } from "discord.js";
import type { ChannelRuntimeProjection, VisibleMessage } from "@/conversation/contextTypes";
import { FRANK_MAX_VISIBLE_MESSAGES } from "@/runtime/limits";

export function visibleDiscordMessage(message: Message): VisibleMessage {
  return {
    id: message.id,
    authorId: message.author.id,
    authorName: message.member?.displayName ?? message.author.username,
    authorUsername: message.author.username,
    content: message.content,
    mentionsBot: message.mentions.users.has(client.user?.id ?? ""),
    repliesToBot: message.mentions.repliedUser?.id === client.user?.id,
    replyToMessageId: message.reference?.messageId ?? null,
    createdAt: message.createdAt.toISOString(),
    fromBot: message.author.id === client.user?.id,
    mentionedUsers: [...message.mentions.users.values()].map(user => ({ id: user.id, username: user.username, displayName: user.displayName })),
    lastEdit: message.editedAt ? { oldContent: null, editedAt: message.editedAt.toISOString() } : null,
    attachments: [...message.attachments.values()].map((attachment) => ({
      name: attachment.name ?? "attachment", url: attachment.url,
      contentType: attachment.contentType ?? "unknown",
    })),
  };
}

export async function hydrateConversation(runtime: ChannelRuntimeProjection, signal: AbortSignal): Promise<ChannelRuntimeProjection> {
  try {
    const work = fetchConversation(runtime);
    const timeout = AbortSignal.any([signal, AbortSignal.timeout(4000)]);
    const messages = await new Promise<VisibleMessage[]>((resolve, reject) => {
      const onAbort = () => reject(timeout.reason);
      timeout.addEventListener("abort", onAbort, { once: true });
      void work.then(resolve, reject).finally(() => timeout.removeEventListener("abort", onAbort));
      if (timeout.aborted) onAbort();
    });
    const byId = new Map(messages.map((message) => [message.id, message]));
    for (const message of runtime.visibleMessages) byId.set(message.id, message);
    return { ...runtime, visibleMessages: [...byId.values()]
      .sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt)).slice(-FRANK_MAX_VISIBLE_MESSAGES) };
  } catch (error) {
    if (signal.aborted) throw error;
    console.warn("[Frank] Using saved conversation after Discord history fetch failed", error instanceof Error ? error.name : "unknown");
    return runtime;
  }
}

async function fetchConversation(runtime: ChannelRuntimeProjection): Promise<VisibleMessage[]> {
  const channel = client.channels.cache.get(runtime.channelId) ?? await client.channels.fetch(runtime.channelId);
  if (!channel?.isTextBased()) return [];
  const messages = await channel.messages.fetch({ limit: 40 });
  const replyIds = new Set(runtime.visibleMessages.slice(-4).flatMap((message) =>
    message.replyToMessageId && !messages.has(message.replyToMessageId) ? [message.replyToMessageId] : []));
  for (const id of replyIds) {
    const parent = await channel.messages.fetch(id).catch(() => null);
    if (parent) messages.set(parent.id, parent);
  }
  return [...messages.values()].filter((message) => !isDebugMessage(message) && (!message.author.bot || message.author.id === client.user?.id))
    .map(visibleDiscordMessage);
}
