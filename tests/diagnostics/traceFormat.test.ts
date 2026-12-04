import { expect, test } from "bun:test";
import { DEBUG_FOOTER, isDebugMessage, traceMessage } from "@/diagnostics/traceFormat";

const context = { guildId: "guild", channelId: "channel", phase: "writer", turnId: "turn", targetMessageId: "message" };

test("debug embeds identify their target, suppress pings, redact credentials, and omit binary bytes", () => {
  const prior = process.env.FRANK_TEST_SECRET;
  process.env.FRANK_TEST_SECRET = "do-not-leak-this-value";
  try {
    const message = traceMessage(context, { kind: "tool_result", label: "recall_memory", data: {
      content: "do-not-leak-this-value", authorization: "private header", max_tokens: 2048, image: new Uint8Array([1, 2, 3]) } });
    const embed = message.embeds[0]?.toJSON();
    expect(embed?.description).not.toContain("do-not-leak-this-value");
    expect(embed?.description).not.toContain("private header");
    expect(embed?.description).toContain("2048");
    expect(embed?.description).toContain("binary: 3 bytes");
    expect(embed?.url).toBe("https://discord.com/channels/guild/channel/message");
    expect(message.allowedMentions.parse).toEqual([]);
    expect(embed?.footer?.text).toContain(DEBUG_FOOTER);
  } finally {
    if (prior === undefined) delete process.env.FRANK_TEST_SECRET;
    else process.env.FRANK_TEST_SECRET = prior;
  }
});

test("large raw outputs remain complete in an attachment instead of silently disappearing", () => {
  const content = "long output ".repeat(1000);
  const message = traceMessage(context, { kind: "output", label: "Raw model output", data: { content } });
  const attachment = message.files[0]?.attachment;
  expect(Buffer.isBuffer(attachment) && attachment.toString().includes(content)).toBe(true);
  expect(message.embeds[0]?.data.description?.length).toBeLessThan(4096);
});

test("trace markers exclude only diagnostic embeds from conversation hydration", () => {
  expect(isDebugMessage({ embeds: [{ footer: { text: `${DEBUG_FOOTER} · turn` } }] })).toBe(true);
  expect(isDebugMessage({ embeds: [{ footer: { text: "a normal embed" } }, { footer: null }] })).toBe(false);
  expect(isDebugMessage({ embeds: [] })).toBe(false);
});
