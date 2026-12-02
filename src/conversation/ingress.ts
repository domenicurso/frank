import { clearHumanTyping } from "@/conversation/turnTaking";
import { resolveDiscordReply } from "@/conversation/discordReply";
import { client } from "@/client";
import { frankDebug } from "@/runtime/debug";
import { getFrankGuildSettings, isFrankChannelAllowed } from "@/configuration/settings";
import { upsertLaneWork } from "@/scheduling/store";
import { appendFrankEvent } from "@/database/stateStore";
import type { DiscordEvent } from "@/conversation/eventTypes";
import type {
  Message,
  MessageReaction,
  PartialMessage,
  PartialMessageReaction,
  PartialUser,
  User,
} from "discord.js";

async function hydrateMessage<T extends Message | PartialMessage>(message: T) {
  if (!message.partial) {
    return message;
  }

  return message.fetch().catch(() => message);
}

function normalizeWords(input: string) {
  const words: string[] = [];
  let current = "";

  for (const char of input.toLowerCase()) {
    const isAlphaNumeric =
      (char >= "a" && char <= "z") || (char >= "0" && char <= "9");

    if (isAlphaNumeric) {
      current += char;
    } else if (current) {
      words.push(current);
      current = "";
    }
  }

  if (current) {
    words.push(current);
  }

  return words;
}

function hasDirectNameMention(message: Message) {
  const botUser = client.user;
  if (!botUser) return false;

  const words = normalizeWords(message.content);
  const fullContent = words.join(" ");
  const names = [
    botUser.username,
    botUser.displayName,
    botUser.globalName,
    "frank",
    "frank botello",
  ]
    .filter(Boolean)
    .map((name) => String(name).toLowerCase());

  for (const name of names) {
    const normalized = normalizeWords(name).join(" ");
    if (!normalized) continue;

    if (normalized.includes(" ")) {
      if (fullContent.includes(normalized)) {
        return true;
      }
      continue;
    }

    if (words.includes(normalized)) {
      return true;
    }
  }

  return false;
}

function collectMentionedUsers(message: Message) {
  return [...message.mentions.users.values()].map((user) => ({
    id: user.id,
    username: user.username,
    displayName:
      message.mentions.members?.get(user.id)?.displayName ||
      user.globalName ||
      user.username,
  }));
}

function collectMentionedChannels(message: Message) {
  return [...message.mentions.channels.values()].map((channel) => ({
    id: channel.id,
    name: "name" in channel && typeof channel.name === "string"
      ? channel.name
      : channel.id,
  }));
}

function collectMediaAttachments(message: Message) {
  const media = [...message.attachments.values()].map((attachment) => ({
    name: attachment.name ?? "attachment",
    url: attachment.url,
    contentType: attachment.contentType ?? "unknown",
  }));

  for (const [index, embed] of message.embeds.entries()) {
    const imageUrl = embed.image?.url ?? embed.thumbnail?.url ?? null;
    if (imageUrl) {
      media.push({
        name: embed.title || `embed-image-${index + 1}`,
        url: imageUrl,
        contentType: guessMediaTypeFromUrl(imageUrl),
      });
    }

    const videoUrl = embed.video?.url ?? null;
    if (videoUrl) {
      media.push({
        name: embed.title || `embed-video-${index + 1}`,
        url: videoUrl,
        contentType: guessMediaTypeFromUrl(videoUrl),
      });
    }
  }

  const byUrl = new Map<string, (typeof media)[number]>();
  for (const item of media) {
    byUrl.set(item.url, item);
  }
  return [...byUrl.values()];
}

function guessMediaTypeFromUrl(url: string) {
  const lower = url.toLowerCase();
  if (lower.includes(".gif")) return "image/gif";
  if (lower.includes(".png")) return "image/png";
  if (lower.includes(".jpg") || lower.includes(".jpeg")) return "image/jpeg";
  if (lower.includes(".webp")) return "image/webp";
  if (lower.includes(".mp4")) return "video/mp4";
  return "unknown";
}

export async function ingestMessageCreate(message: Message) {
  if (!message.guild || message.author.bot || !message.channel.isTextBased()) return;

  clearHumanTyping(message.channel.id, message.author.id);
  const settings = await getFrankGuildSettings(message.guild.id);
  if (!settings.enabled) return;
  if (!(await isFrankChannelAllowed(message.guild.id, message.channel.id))) return;
  const mentionsBot =
    message.mentions.users.has(client.user?.id ?? "") || hasDirectNameMention(message);
  const mentionedUsers = collectMentionedUsers(message);
  const mentionedChannels = collectMentionedChannels(message);
  const replied = await resolveDiscordReply(message);
  const replyPreview = replied ? {
    authorId: replied.author.id,
    authorName: replied.member?.displayName || replied.author.username,
    authorUsername: replied.author.username,
    content: replied.content,
  } : null;
  const attachments = collectMediaAttachments(message);

  const event: DiscordEvent = {
    type: "message_create",
    eventKey: `message_create:${message.id}`,
    guildId: message.guild.id,
    channelId: message.channel.id,
    messageId: message.id,
    authorId: message.author.id,
    authorName: message.member?.displayName || message.author.username,
    authorUsername: message.author.username,
    content: message.content,
    mentionsBot,
    repliesToBot: replied?.author.id === client.user?.id || message.mentions.repliedUser?.id === client.user?.id,
    mentionsUserIds: [...message.mentions.users.keys()],
    mentionedUsers,
    mentionedChannels,
    replyToMessageId: message.reference?.messageId ?? null,
    replyPreview,
    createdAt: message.createdAt.toISOString(),
    attachments,
  };

  frankDebug("ingress", "message_create.input", {
    guildId: message.guild.id,
    channelId: message.channel.id,
    messageId: message.id,
    authorId: message.author.id,
    content: message.content,
    mentionsBot,
    mentionedUsers,
    mentionedChannels,
    replyToMessageId: message.reference?.messageId ?? null,
    replyPreview,
  });

  const eventId = await appendFrankEvent(event);
  await upsertLaneWork("lane_update", { eventId }, {
    dedupeKey: `lane-update:${eventId}`,
    guildId: message.guild.id,
    channelId: message.channel.id,
    availableAt: new Date(),
  });

  frankDebug("ingress", "message_create.output", {
    eventId,
    scheduledJobs: ["lane_update"],
  });
}

export async function ingestMessageUpdate(
  oldMessage: Message | PartialMessage,
  newMessage: Message | PartialMessage,
) {
  const resolvedNewMessage = await hydrateMessage(newMessage);
  if (!resolvedNewMessage.guild || !resolvedNewMessage.channel?.isTextBased()) {
    return;
  }
  if (
    !(
      await isFrankChannelAllowed(
        resolvedNewMessage.guild.id,
        resolvedNewMessage.channel.id,
      )
    )
  ) {
    return;
  }

  const event: DiscordEvent = {
    type: "message_update",
    eventKey: `message_update:${resolvedNewMessage.id}:${Date.now()}`,
    guildId: resolvedNewMessage.guild.id,
    channelId: resolvedNewMessage.channel.id,
    messageId: resolvedNewMessage.id,
    oldContent: "content" in oldMessage ? oldMessage.content ?? null : null,
    newContent: resolvedNewMessage.content ?? "",
    editedAt: new Date().toISOString(),
  };

  frankDebug("ingress", "message_update.input", {
    guildId: resolvedNewMessage.guild.id,
    channelId: resolvedNewMessage.channel.id,
    messageId: resolvedNewMessage.id,
    oldContent: "content" in oldMessage ? oldMessage.content ?? null : null,
    newContent: resolvedNewMessage.content ?? "",
  });

  const eventId = await appendFrankEvent(event);
  await upsertLaneWork("lane_update", { eventId }, {
    dedupeKey: `lane-update:${eventId}`,
    guildId: resolvedNewMessage.guild.id,
    channelId: resolvedNewMessage.channel.id,
    availableAt: new Date(),
  });

  frankDebug("ingress", "message_update.output", { eventId });
}

export async function ingestMessageDelete(message: Message | PartialMessage) {
  const resolvedMessage = await hydrateMessage(message);
  if (!resolvedMessage.guild || !resolvedMessage.channel?.isTextBased()) return;
  if (
    !(await isFrankChannelAllowed(
      resolvedMessage.guild.id,
      resolvedMessage.channel.id,
    ))
  ) {
    return;
  }

  const event: DiscordEvent = {
    type: "message_delete",
    eventKey: `message_delete:${resolvedMessage.id}:${Date.now()}`,
    guildId: resolvedMessage.guild.id,
    channelId: resolvedMessage.channel.id,
    messageId: resolvedMessage.id,
    authorId: resolvedMessage.author?.id ?? null,
    authorName:
      resolvedMessage.member?.displayName ??
      resolvedMessage.author?.globalName ??
      resolvedMessage.author?.username ??
      null,
    authorUsername: resolvedMessage.author?.username ?? null,
    content: resolvedMessage.content ?? null,
    deletedAt: new Date().toISOString(),
  };

  frankDebug("ingress", "message_delete.input", {
    guildId: resolvedMessage.guild.id,
    channelId: resolvedMessage.channel.id,
    messageId: resolvedMessage.id,
    authorId: resolvedMessage.author?.id ?? null,
    content: resolvedMessage.content ?? null,
  });

  const eventId = await appendFrankEvent(event);
  await upsertLaneWork("lane_update", { eventId }, {
    dedupeKey: `lane-update:${eventId}`,
    guildId: resolvedMessage.guild.id,
    channelId: resolvedMessage.channel.id,
    availableAt: new Date(),
  });

  frankDebug("ingress", "message_delete.output", { eventId });
}

export async function ingestReactionAdd(
  reaction: MessageReaction | PartialMessageReaction,
  user: User | PartialUser,
) {
  const resolvedReaction = reaction.partial
    ? await reaction.fetch().catch(() => reaction)
    : reaction;
  const message = await hydrateMessage(resolvedReaction.message);
  const resolvedUser =
    "partial" in user && user.partial
      ? await user.fetch().catch(() => user)
      : user;

  if (!message.guild || !message.channel?.isTextBased() || resolvedUser.bot) return;
  if (!(await isFrankChannelAllowed(message.guild.id, message.channel.id))) return;

  const event: DiscordEvent = {
    type: "reaction_add",
    eventKey: `reaction_add:${message.id}:${resolvedUser.id}:${Date.now()}`,
    guildId: message.guild.id,
    channelId: message.channel.id,
    messageId: message.id,
    userId: resolvedUser.id,
    userName:
      message.guild.members.cache.get(resolvedUser.id)?.displayName ||
      resolvedUser.globalName ||
      resolvedUser.username ||
      resolvedUser.id,
    userUsername: resolvedUser.username || resolvedUser.id,
    emoji: resolvedReaction.emoji.name ?? resolvedReaction.emoji.toString(),
    createdAt: new Date().toISOString(),
  };

  frankDebug("ingress", "reaction_add.input", {
    guildId: message.guild.id,
    channelId: message.channel.id,
    messageId: message.id,
    userId: resolvedUser.id,
    userName: event.userName,
    emoji: event.emoji,
  });

  const eventId = await appendFrankEvent(event);
  await upsertLaneWork("lane_update", { eventId }, {
    dedupeKey: `lane-update:${eventId}`,
    guildId: message.guild.id,
    channelId: message.channel.id,
    availableAt: new Date(),
  });

  frankDebug("ingress", "reaction_add.output", { eventId });
}
