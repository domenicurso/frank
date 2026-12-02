import { isUserIgnored } from "@/configuration/ignores";
import type { ResponseSnapshot } from "@/character/types";

export async function isIgnoredSnapshot(snapshot: ResponseSnapshot): Promise<boolean> {
  const eventAuthor = snapshot.focusEvents?.flatMap((event) => event.type === "reaction_add" ?
    [event.userId] : event.type === "message_delete" && event.authorId ? [event.authorId] : []).at(-1);
  const authorId = snapshot.focusAuthorId ?? eventAuthor ?? snapshot.focusMessages?.at(-1)?.authorId ??
    snapshot.visibleMessages.find((message) => message.id === snapshot.anchorMessageId)?.authorId;
  return isUserIgnored(snapshot.guildId, authorId);
}

export async function assertUserNotIgnored(snapshot: ResponseSnapshot): Promise<void> {
  // Use the executor's existing cancellation path to stop an unsent reply.
  if (await isIgnoredSnapshot(snapshot)) throw new Error("channel_shift");
}
