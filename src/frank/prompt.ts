import { CHARACTER_SYSTEM_PROMPT } from "@/frank/characterVoice";
import { renderTokenGuide, renderVisibleMessage } from "@/frank/messageContext";
import type { ResponseSnapshot } from "@/frank/types";

function renderVisibleMessages(snapshot: ResponseSnapshot) {
  const focusIds = new Set((snapshot.focusMessages ?? []).map((message) => message.id));
  const roomMessages = snapshot.visibleMessages.filter((message) => !focusIds.has(message.id));

  if (roomMessages.length === 0) {
    return "No extra room context.";
  }

  return roomMessages
    .map((message) => renderVisibleMessage(message, snapshot.visibleMessages))
    .join("\n");
}

function renderMemory(snapshot: ResponseSnapshot) {
  if (snapshot.memory.length === 0) {
    return "No durable profile memory.";
  }

  return snapshot.memory
    .map((memory) => `- ${memory.subject}: ${memory.summary}`)
    .join("\n");
}

function renderPendingIntent(snapshot: ResponseSnapshot) {
  const pendingIntent = snapshot.pendingIntentContext ?? snapshot.pendingIntent;
  if (!pendingIntent || pendingIntent.remainingChunks.length === 0) {
    return "No interrupted draft from the previous turn.";
  }

  return [
    "- This is an abandoned draft from immediately before the latest activity",
    "- You should use it to shape the continuation of your message, but do not copy it blindly",
    ...pendingIntent.remainingChunks.map((chunk) => `- ${chunk}`),
  ].join("\n");
}

function renderFocusMessages(snapshot: ResponseSnapshot) {
  const focusMessages = snapshot.focusMessages ?? [];

  if (focusMessages.length === 0) {
    return "No specific focused message.";
  }

  return focusMessages
    .map((message) => renderVisibleMessage(message, snapshot.visibleMessages))
    .join("\n");
}

function renderFocusEvents(snapshot: ResponseSnapshot) {
  const focusEvents = snapshot.focusEvents ?? [];

  if (focusEvents.length === 0) {
    return "No edits, deletes, or reactions are part of this trigger.";
  }

  return focusEvents.map((event) => {
    if (event.type === "message_update") {
      const before = event.oldContent?.trim() || "<empty>";
      const after = event.newContent.trim() || "<empty>";
      return `- message ${event.messageId} was edited from "${before}" to "${after}"`;
    }

    if (event.type === "message_delete") {
      const author = event.authorUsername
        ? `@${event.authorUsername} (${event.authorName || event.authorUsername})`
        : "someone";
      const content = event.content?.trim() ? ` "${event.content.trim()}"` : "";
      return `- ${author} deleted message ${event.messageId}${content}`;
    }

    return `- @${event.userUsername} (${event.userName}) reacted ${event.emoji} to message ${event.messageId}`;
  }).join("\n");
}

export function buildCharacterSystemPrompt(): string {
  return CHARACTER_SYSTEM_PROMPT;
}

export function buildCharacterUserPrompt(snapshot: ResponseSnapshot) {
  return `Concern reason: ${snapshot.attentionDecision.reason}

Current asks:
${renderFocusMessages(snapshot)}

Trigger activity:
${renderFocusEvents(snapshot)}

Reply anchor:
- Reply visibly to message id: ${snapshot.anchorMessageId ?? "none"}
- The reply target is separate from the broader concern set above.

Relevant profile memory:
${renderMemory(snapshot)}

Interrupted draft:
${renderPendingIntent(snapshot)}

Humanized tokens:
${renderTokenGuide(snapshot)}

Visual note:
- Recent image/gif attachments may be attached below this text as model-visible image inputs.
- If the chat asks what is in an image, answer from the image when possible.

Room context:
${renderVisibleMessages(snapshot)}

Before returning JSON, choose the most natural response type:
- direct answer
- quick reaction
- clarification question
- joke
- help response
- acknowledge an edit, delete, or reaction
- continuation of interrupted thought

Do not explain that choice.

Return JSON with:
- chunks: array of { "text": string }
- reactionEmoji?: string | null`;
}
