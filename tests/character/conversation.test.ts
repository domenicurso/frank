import { afterEach, expect, spyOn, test } from "bun:test";
import sharp from "sharp";
import { buildCharacterConversation } from "@/character/conversation";
import { conversationMessage, conversationSnapshot } from "@tests/fixtures/conversation";

afterEach(() => { spyOn(globalThis, "fetch").mockRestore(); });

test("activity after Frank's latest message ends with user context rather than assistant prefill", async () => {
  const snapshot = conversationSnapshot();
  snapshot.visibleMessages = snapshot.visibleMessages.filter((message) => message.fromBot);
  snapshot.focusMessages = [];
  snapshot.focusEvents = [{ type: "message_delete", messageId: "human", authorId: "dom",
    authorName: "dom", authorUsername: "dom", content: "never mind", deletedAt: new Date().toISOString() }];
  const messages = await buildCharacterConversation(snapshot, new AbortController().signal);
  expect(messages.at(-1)?.role).toBe("user");
  expect(messages.at(-1)?.content).toContain("never mind");
  expect(messages.some((message) => message.role === "assistant")).toBe(true);
});

test("room history uses real assistant turns and named human messages in chronological order", async () => {
  const snapshot = conversationSnapshot();
  snapshot.visibleMessages.reverse();
  const messages = await buildCharacterConversation(snapshot, new AbortController().signal);
  expect(messages.map((message) => message.role)).toEqual(["user", "assistant", "user", "user"]);
  expect(messages[1]?.content).toContain("5 months and you open with a performance review");
  expect(messages[1]?.content).toContain("Frank sent message frank at");
  expect(messages[2]?.content).toContain("youre so forced");
  expect(messages[2]?.content).toContain("dom");
  expect(messages.filter((message) => String(message.content).includes("youre so forced"))).toHaveLength(1);
  expect(JSON.stringify(messages)).not.toContain("Return action, chunks");
  expect(JSON.stringify(messages)).not.toContain("No durable profile memory");
});

test("replies retain their parent context and image-only messages remain visible", async () => {
  const snapshot = conversationSnapshot();
  snapshot.visibleMessages.push(conversationMessage({ id: "followup", content: "why", replyToMessageId: "frank" }));
  snapshot.visibleMessages.push(conversationMessage({ id: "image", content: "", attachments: [
    { name: "map.png", contentType: "image/png", url: "" },
  ] }));
  const messages = await buildCharacterConversation(snapshot, new AbortController().signal);
  expect(JSON.stringify(messages)).toContain("performance review");
  expect(JSON.stringify(messages)).toContain("+ reply:");
  expect(JSON.stringify(messages)).toContain("map.png");
});

test("prepared images stay with their author instead of becoming the latest human turn", async () => {
  const image = await sharp({ create: { width: 10, height: 10, channels: 3, background: "red" } }).png().toBuffer();
  spyOn(globalThis, "fetch").mockImplementation(Object.assign(async () => new Response(image), {
    preconnect: globalThis.fetch.preconnect,
  }));
  const snapshot = conversationSnapshot();
  snapshot.visibleMessages = [
    conversationMessage({ id: "picture", content: "look at this", attachments: [
      { name: "map.png", contentType: "image/png", url: "https://cdn.discordapp.com/map.png" },
    ], createdAt: "2026-11-30T22:00:00.000Z" }),
    conversationMessage({ id: "question", content: "what do you think", createdAt: "2026-11-30T22:00:01.000Z" }),
  ];
  snapshot.focusMessages = [];
  const messages = await buildCharacterConversation(snapshot, new AbortController().signal);
  expect(messages).toHaveLength(4);
  const content = messages[2]?.content;
  expect(Array.isArray(content) && content.some((part) => part.type === "image")).toBe(true);
  expect(JSON.stringify(content)).toContain("look at this");
  expect(JSON.stringify(content)).toContain("Current visual for message picture");
  expect(messages[1]?.content).toContain("what do you think");
});

test("interleaved speakers get separate focused turns and only their relevant images", async () => {
  const fetchImage = spyOn(globalThis, "fetch");
  const dom = conversationMessage({ id: "dom-image", content: "before you were frank" });
  const sam = conversationMessage({ id: "sam-question", authorId: "sam", authorName: "Sam", content: "was he cast well",
    attachments: [{ name: "unrelated.png", contentType: "image/png", url: "https://cdn.discordapp.com/unrelated.png" }] });
  const snapshot = conversationSnapshot();
  snapshot.visibleMessages = [dom, sam];
  snapshot.focusAuthorId = dom.authorId;
  snapshot.focusMessages = [dom];
  snapshot.anchorMessageId = dom.id;
  const domTurn = await buildCharacterConversation(snapshot, new AbortController().signal);
  expect(domTurn.at(-1)?.content).toContain("respond ONLY to dom [message dom-image]");
  expect(domTurn.at(-1)?.content).toContain("Do not answer their separate questions or images");
  expect(fetchImage).not.toHaveBeenCalled();
  snapshot.focusMessages = [{ ...sam, attachments: [] }];
  snapshot.focusAuthorId = sam.authorId;
  snapshot.anchorMessageId = sam.id;
  const samTurn = await buildCharacterConversation(snapshot, new AbortController().signal);
  expect(samTurn.at(-1)?.content).toContain("respond ONLY to Sam [message sam-question]");
});


test("a queued earlier comment cannot be treated as a response to Frank’s later answer", async () => {
  const seb = conversationMessage({ id: "seb", authorId: "seb", authorName: "Seb", content: "kino is ball knowledge frank",
    createdAt: "2026-12-04T03:27:00Z" });
  const later = conversationMessage({ id: "answer-to-mechanical", authorId: "frank", fromBot: true,
    content: "gruppa krovi is a classic", createdAt: "2026-12-04T03:27:10Z" });
  const snapshot = conversationSnapshot();
  Object.assign(snapshot, { visibleMessages: [seb, later], focusMessages: [seb], focusAuthorId: "seb", anchorMessageId: "seb" });
  const messages = await buildCharacterConversation(snapshot, new AbortController().signal);
  expect(messages.at(-1)?.content).toContain("AFTER the current sender spoke: answer-to-mechanical");
  expect(messages.at(-1)?.content).toContain("could not have been replying to those later statements");
});
