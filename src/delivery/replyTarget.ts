import { getChannelRuntime } from "@/database/stateStore";
import type { ResponseSnapshot } from "@/character/types";

export function shouldSendAsReply(snapshot: ResponseSnapshot): boolean {
  if (!snapshot.anchorMessageId) return false;
  const anchorIndex = snapshot.visibleMessages.findIndex(message => message.id === snapshot.anchorMessageId);
  if (anchorIndex < 0) return true;
  const authorId = snapshot.focusAuthorId ?? snapshot.visibleMessages[anchorIndex]?.authorId;
  return snapshot.visibleMessages.length - anchorIndex > 3 ||
    snapshot.visibleMessages.slice(anchorIndex + 1).some(message => !message.fromBot && message.authorId !== authorId);
}

export async function replyAnchor(snapshot: ResponseSnapshot): Promise<string | null> {
  if (!snapshot.anchorMessageId) return null;
  // Someone can speak while generation is in flight; use the room at send time.
  const runtime = await getChannelRuntime(snapshot.guildId, snapshot.channelId);
  return shouldSendAsReply({ ...snapshot, visibleMessages: runtime.visibleMessages }) ? snapshot.anchorMessageId : null;
}
