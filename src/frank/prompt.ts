import { renderConversation } from "@/frank/conversationContext";
import { renderSharedGifs } from "@/frank/sharedGifs";
import { CHARACTER_SYSTEM_PROMPT } from "@/frank/characterVoice";
import { renderTokenGuide } from "@/frank/messageContext";
import type { ResponseSnapshot } from "@/frank/types";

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

export function buildCharacterUserPrompt(snapshot: ResponseSnapshot): string {
  return `Current time: ${new Date().toISOString()}
Reply anchor: ${snapshot.anchorMessageId ?? "none"}
Trigger: ${snapshot.attentionDecision.reason}

Chronological conversation (trigger messages are marked):
${renderConversation(snapshot)}

Edits, deletions, and reactions:
${renderFocusEvents(snapshot)}

Relevant memory:
${renderMemory(snapshot)}

Abandoned draft:
${renderPendingIntent(snapshot)}

Mention tokens:
${renderTokenGuide(snapshot)}

Available GIFs shared in this room:
${renderSharedGifs(snapshot)}

Choose action respond, react, or ignore. Use empty chunks for silence or a reaction alone.
For a GIF, choose a gifId from the available list or null; never invent a GIF URL.
Return action, chunks, reactionEmoji (or null), and gifId (or null).`;
}
