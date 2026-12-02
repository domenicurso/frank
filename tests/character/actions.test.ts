import { expect, test } from "bun:test";
import { resolveCharacterReply } from "@/character/actions";
import { conversationSnapshot } from "@tests/fixtures/conversation";

const snapshot = conversationSnapshot();

test("ordinary model text becomes a reply without a JSON envelope", () => {
  expect(resolveCharacterReply({ text: "public school with a tuition, got it", calls: [], snapshot, maxMessages: 5 }))
    .toMatchObject({ action: "respond", chunks: [{ text: "public school with a tuition, got it" }] });
});

test("silence suppresses accompanying text and reaction-only actions need no message", () => {
  expect(resolveCharacterReply({ text: "fine. going quiet.", snapshot, maxMessages: 5,
    calls: [{ type: "tool-call", toolCallId: "quiet", toolName: "stay_quiet", input: {} }] }))
    .toMatchObject({ action: "ignore", chunks: [], reactionEmoji: null });
  expect(resolveCharacterReply({ text: "", snapshot, maxMessages: 5,
    calls: [{ type: "tool-call", toolCallId: "react", toolName: "react", input: { emoji: "🫡" } }] }))
    .toMatchObject({ action: "react", chunks: [], reactionEmoji: "🫡" });
});

test("GIF actions select saved links and cannot post an invented id", () => {
  const room = { ...snapshot, sharedGifs: [{ id: "speed", label: "speed", url: "https://klipy.com/gifs/speed-ishowspeed-73" }] };
  const plan = (gifId: string) => resolveCharacterReply({ text: "", snapshot: room, maxMessages: 5,
    calls: [{ type: "tool-call", toolCallId: "gif", toolName: "send_gif", input: { gifId } }] });
  expect(plan("speed").chunks).toEqual([{ text: "https://klipy.com/gifs/speed-ishowspeed-73" }]);
  expect(plan("invented").chunks).toEqual([]);
});
