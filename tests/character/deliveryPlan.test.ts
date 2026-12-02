import { expect, test } from "bun:test";
import { partialDeliveryPlan, resolveDeliveryPlan } from "@/character/deliveryPlan";
import { conversationMessage, conversationSnapshot } from "@tests/fixtures/conversation";
import { conversationMessages, renderConversation } from "@/conversation/conversationContext";
import { availableSharedGifs, collectSharedGifs, isSharedGifUrl } from "@/media/sharedGifs";

test("ignore and reaction-only decisions discard text without inventing a placeholder", () => {
  const snapshot = conversationSnapshot();
  const value = { action: "ignore" as const, chunks: [{ text: "discard me" }], reactionEmoji: "😭", gifId: null };
  expect(resolveDeliveryPlan({ value, snapshot, maxMessages: 5 })).toEqual({ action: "ignore", chunks: [], reactionEmoji: null });
  expect(resolveDeliveryPlan({ value: { ...value, action: "react" }, snapshot, maxMessages: 5 }))
    .toEqual({ action: "react", chunks: [], reactionEmoji: "😭" });
  expect(partialDeliveryPlan({ chunks: [{ text: "provisional" }] }, 5).chunks).toEqual([]);
});

test("GIF-only responses use a saved candidate and unknown ids cannot create links", () => {
  const snapshot = conversationSnapshot();
  snapshot.sharedGifs = [{ id: "old-speed", label: "speed ohio respect", url: "https://klipy.com/gifs/speed-ishowspeed-73" }];
  const value = { action: "respond" as const, chunks: [], reactionEmoji: null, gifId: "old-speed" };
  expect(resolveDeliveryPlan({ value, snapshot, maxMessages: 1 }).chunks).toEqual([{ text: "https://klipy.com/gifs/speed-ishowspeed-73" }]);
  expect(resolveDeliveryPlan({ value: { ...value, gifId: "invented" }, snapshot, maxMessages: 1 }).chunks).toEqual([]);
  expect(availableSharedGifs(snapshot)).toHaveLength(1);
});

test("collects actual shared GIFs and rejects lookalike hosts", () => {
  const snapshot = conversationSnapshot();
  snapshot.visibleMessages.push(conversationMessage({ id: "gif", content: "https://tenor.com/view/speed-123" }));
  expect(collectSharedGifs(snapshot).map((gif) => gif.url)).toEqual(["https://tenor.com/view/speed-123"]);
  expect(isSharedGifUrl("https://tenor.com.evil.example/view/123")).toBe(false);
  expect(isSharedGifUrl("https://evil.example/image.gif")).toBe(false);
});

test("merged focus messages appear once in chronology and retain the Frank speaker marker", () => {
  const snapshot = conversationSnapshot();
  snapshot.visibleMessages.reverse();
  expect(conversationMessages(snapshot).map((message) => message.id)).toEqual(["frank", "human"]);
  const transcript = renderConversation(snapshot);
  expect(transcript.indexOf("[Frank, context]")).toBeLessThan(transcript.indexOf("[human, trigger]"));
  expect(transcript.match(/youre so forced/g)).toHaveLength(1);
});

test("generated GIF links cannot bypass saved candidate selection", () => {
  const snapshot = conversationSnapshot();
  snapshot.visibleMessages.push(conversationMessage({ id: "gif", content:
    "[tenor.com/view/kendrick-123](https://tenor.com/view/kendrick-123)" }));
  const gif = availableSharedGifs(snapshot)[0];
  expect(gif?.url).toBe("https://tenor.com/view/kendrick-123");
  const value = { action: "respond" as const, reactionEmoji: null, gifId: gif?.id ?? null,
    chunks: [{ text: "https://media1.tenor.com/m/invented/kendrick.gif" }, { text: "lol" }] };
  expect(resolveDeliveryPlan({ value, snapshot, maxMessages: 3 }).chunks).toEqual([
    { text: "lol" }, { text: "https://tenor.com/view/kendrick-123" },
  ]);
  expect(resolveDeliveryPlan({ value: { ...value, gifId: null }, snapshot, maxMessages: 3 }).chunks)
    .toEqual([{ text: "lol" }]);
});

test("GIF sanitizing keeps ordinary links and text while removing GIF markdown", () => {
  const snapshot = conversationSnapshot();
  const value = { action: "respond" as const, reactionEmoji: null, gifId: null,
    chunks: [{ text: "lol [this gif](https://media.tenor.com/fake/a.gif)" }, { text: "https://example.com/article" }] };
  expect(resolveDeliveryPlan({ value, snapshot, maxMessages: 3 }).chunks).toEqual([
    { text: "lol" }, { text: "https://example.com/article" },
  ]);
});

test("Frank's own GIF output cannot seed the shared library", () => {
  const snapshot = conversationSnapshot();
  snapshot.visibleMessages.push(conversationMessage({ id: "fake", fromBot: true,
    content: "https://media1.tenor.com/m/invented/kendrick.gif" }));
  expect(availableSharedGifs(snapshot)).toEqual([]);
});

test("a shared GIF page wins over Discord's preview image URL", () => {
  const snapshot = conversationSnapshot();
  snapshot.visibleMessages.push(conversationMessage({ id: "tenor", content: "https://tenor.com/view/kendrick-gif-123",
    attachments: [{ name: "Kendrick preview", contentType: "image/gif", url: "https://media1.tenor.com/m/preview/kendrick.gif" }] }));
  expect(availableSharedGifs(snapshot).map((gif) => gif.url)).toEqual(["https://tenor.com/view/kendrick-gif-123"]);
});

test("standalone italic narration is discarded before Discord delivery", () => {
  const snapshot = conversationSnapshot();
  const value = { action: "respond" as const, reactionEmoji: null, gifId: null,
    chunks: [{ text: "fine. going quiet.\n\n*stares at you in binary*" }, { text: "_rolls eyes_" }] };
  expect(resolveDeliveryPlan({ value, snapshot, maxMessages: 3 }).chunks)
    .toEqual([{ text: "fine. going quiet." }]);
  expect(partialDeliveryPlan(value, 3).chunks).toEqual([{ text: "fine. going quiet." }]);
});

test("normal emphasis, code, and separate thoughts survive the narration filter", () => {
  const snapshot = conversationSnapshot();
  const chunks = [{ text: "that is *actually* wild" }, { text: "**yes**" }, { text: "```\n*example*\n```" }];
  const value = { action: "respond" as const, reactionEmoji: null, gifId: null, chunks };
  expect(resolveDeliveryPlan({ value, snapshot, maxMessages: 3 }).chunks).toEqual(chunks);
});
