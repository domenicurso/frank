import { expect, test } from "bun:test";
import { renderTranscriptMessage } from "@/conversation/transcript";
import { conversationMessage } from "@tests/fixtures/conversation";

test("transcripts retain time and readable speakers without repeating Discord IDs", () => {
  const parent = conversationMessage({ id: "1578963948638830593", authorId: "1134870427135651970", content: "how are you?" });
  const reply = conversationMessage({ id: "1578963948638830594", content: "good", replyToMessageId: parent.id });
  const text = renderTranscriptMessage(reply, [parent, reply]);
  expect(text).toContain("[@dom");
  expect(text).toContain("good");
  expect(text).toContain("+ reply:");
  expect(text).toContain("how are you?");
  expect(text).toMatch(/\d{1,2}:\d{2}/);
  expect(text).not.toContain(parent.id);
  expect(text).not.toContain(reply.id);
  expect(text).not.toContain(parent.authorId);
  expect(renderTranscriptMessage({ ...reply, fromBot: true }, [reply])).toContain("[Frank] good");
});
