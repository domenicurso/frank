type ReplyReference<Parent> = {
  id: string;
  reference: { messageId?: string | null } | null;
  channel: { messages: { cache: { get(id: string): Parent | undefined } } };
  fetchReference(): Promise<Parent>;
};

export async function resolveDiscordReply<Parent>(message: ReplyReference<Parent>): Promise<Parent | null> {
  if (!message.reference?.messageId) return null;
  const cached = message.channel.messages.cache.get(message.reference.messageId);
  if (cached) return cached;
  try {
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      return await Promise.race([message.fetchReference(), new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error("Reply reference fetch timed out")), 2000);
      })]);
    } finally {
      clearTimeout(timer);
    }
  } catch (error) {
    // Deleted or inaccessible references must not prevent ingestion of the new message.
    console.warn("[Frank] Could not fetch reply reference", message.id, error instanceof Error ? error.name : "unknown");
    return null;
  }
}
