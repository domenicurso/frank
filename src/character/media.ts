import { prepareVisualInput } from "@/media/visualInput";
import { conversationMessages } from "@/conversation/conversationContext";
import { humanizedUserToken } from "@/conversation/messageContext";
import type { ResponseSnapshot } from "@/character/types";

const MAX_MEDIA_PARTS = 2;

function inferContentType(attachment: { name: string; contentType?: string }) {
  const explicit = attachment.contentType?.toLowerCase();
  if (explicit && explicit !== "unknown") {
    return explicit;
  }

  const lowerName = attachment.name.toLowerCase();
  if (lowerName.endsWith(".gif")) return "image/gif";
  if (lowerName.endsWith(".png")) return "image/png";
  if (lowerName.endsWith(".jpg") || lowerName.endsWith(".jpeg")) {
    return "image/jpeg";
  }
  if (lowerName.endsWith(".webp")) return "image/webp";
  if (lowerName.endsWith(".avif")) return "image/avif";
  return "unknown";
}

function collectRecentVisualMedia(snapshot: ResponseSnapshot) {
  const focusIds = new Set((snapshot.focusMessages ?? []).map((message) => message.id));
  const replyIds = new Set((snapshot.focusMessages ?? []).map((message) => message.replyToMessageId));
  const messages = conversationMessages(snapshot).filter((message) => !message.fromBot &&
    (!focusIds.size || focusIds.has(message.id) || replyIds.has(message.id))).sort((a, b) =>
    Number(focusIds.has(a.id) || replyIds.has(a.id)) - Number(focusIds.has(b.id) || replyIds.has(b.id)));

  const media = messages
    .flatMap((message) =>
      (message.attachments ?? []).map((attachment) => {
        const contentType = inferContentType(attachment);
        return {
          messageId: message.id,
          authorToken: humanizedUserToken({
            username: message.authorUsername,
            displayName: message.authorName,
          }),
          content: message.content,
          name: attachment.name,
          url:
            typeof attachment.url === "string" && attachment.url.length > 0
              ? attachment.url
              : null,
          contentType,
        };
      }),
    )
    .filter((attachment) => attachment.url?.startsWith("http"))
    .filter((attachment) => attachment.contentType.startsWith("image/"))
    .slice(-MAX_MEDIA_PARTS);

  return media;
}

export async function prepareConversationMedia(snapshot: ResponseSnapshot, signal: AbortSignal) {
  return Promise.all(collectRecentVisualMedia(snapshot).map(async (attachment) => ({
    ...attachment, image: attachment.url ? await prepareVisualInput(attachment.url, signal) : null,
  })));
}
