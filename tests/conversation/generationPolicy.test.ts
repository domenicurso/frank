import { describe, expect, test } from "bun:test";

import { shouldSkipStaleGenerationSnapshot } from "@/conversation/generationPolicy";
import type { ChannelRuntimeProjection } from "@/conversation/contextTypes";
import type { ResponseSnapshot } from "@/character/types";

function makeRuntime(
  overrides: Partial<ChannelRuntimeProjection> = {},
): ChannelRuntimeProjection {
  return {
    guildId: "guild",
    channelId: "channel",
    visibleMessages: [],
    recentEventIds: [],
    ...overrides,
    activeIntentId: overrides.activeIntentId ?? null,
    activeIntentRevision: overrides.activeIntentRevision ?? null,
    activeSnapshotId: overrides.activeSnapshotId ?? null,
    activeSnapshotCreatedAt: overrides.activeSnapshotCreatedAt ?? null,
    activeJobId: overrides.activeJobId ?? null,
    lastBotMessageId: overrides.lastBotMessageId ?? null,
    lastBotSentAt: overrides.lastBotSentAt ?? null,
    lastMentionAt: overrides.lastMentionAt ?? null,
    pendingIntent: overrides.pendingIntent ?? null,
    lastResponseEventId: overrides.lastResponseEventId ?? null,
    lastHumanMessageAt: overrides.lastHumanMessageAt ?? null,
  };
}

function makeSnapshot(
  overrides: Partial<ResponseSnapshot> = {},
): ResponseSnapshot {
  return {
    id: "snapshot-1",
    guildId: "guild",
    channelId: "channel",
    createdAt: "2026-06-14T01:40:00.000Z",
    anchorMessageId: "message-1",
    visibleMessages: [],
    pendingIntent: null,
    memory: [],
    attentionDecision: {
      shouldRespond: true,
      reason: "direct_mention",
      targetMessageId: "message-1",
      opportunismScore: 1,
    },
    ...overrides,
  };
}

describe("shouldSkipStaleGenerationSnapshot", () => {
  test("skips when newer human activity exists", () => {
    expect(
      shouldSkipStaleGenerationSnapshot({
        runtime: makeRuntime({
          lastHumanMessageAt: "2026-06-14T01:40:05.000Z",
        }),
        snapshot: makeSnapshot(),
      }),
    ).toBe(true);
  });

  test("skips when a newer bot send already happened", () => {
    expect(
      shouldSkipStaleGenerationSnapshot({
        runtime: makeRuntime({
          lastBotSentAt: "2026-06-14T01:40:05.000Z",
        }),
        snapshot: makeSnapshot(),
      }),
    ).toBe(true);
  });

  test("keeps a snapshot that still matches the latest runtime state", () => {
    expect(
      shouldSkipStaleGenerationSnapshot({
        runtime: makeRuntime({
          lastHumanMessageAt: "2026-06-14T01:39:58.000Z",
          lastBotSentAt: "2026-06-14T01:39:50.000Z",
        }),
        snapshot: makeSnapshot(),
      }),
    ).toBe(false);
  });
});
