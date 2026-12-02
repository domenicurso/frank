import { expect, test } from "bun:test";
import { PermissionFlagsBits, PermissionsBitField } from "discord.js";
import { definition } from "@/commands/memory";
import { memoryAccess, memoryId, parseMemorySession, type BrowserSession } from "@/memory/browser/session";
import { pagedMemories } from "@/memory/browser/entries";
import type { MemoryEvidence } from "@/memory/types";

const session: BrowserSession = { owner: "123456789012345678", target: "123456789012345679", expires: 9999999999,
  page: 0, filter: "a", row: "", action: "profile" };

test("/memory opens a browser with an optional person rather than requiring evidence ids or subcommands", () => {
  const command = definition.toJSON();
  expect(command.options?.map(option => option.name)).toEqual(["user"]);
  expect(command.default_member_permissions).toBe(PermissionFlagsBits.ManageGuild.toString());
  expect(command.dm_permission).toBe(false);
});

test("memory controls enforce the panel owner, expiration, server context and current manager permission", () => {
  const parsed = parseMemorySession(memoryId(session, { action: "edit", row: "1234" }));
  const viewer = { id: session.owner, guildId: "guild", permissions: new PermissionsBitField(PermissionFlagsBits.ManageGuild) };
  expect(memoryAccess(parsed, viewer)).toBeNull();
  expect(memoryAccess(parsed, { ...viewer, permissions: null })).not.toBeNull();
  expect(memoryAccess(parsed, { ...viewer, id: session.target })).not.toBeNull();
  expect(memoryAccess(parsed, { ...viewer, guildId: null })).not.toBeNull();
  expect(memoryAccess(parsed, { ...viewer, now: parsed.expires * 1000 })).not.toBeNull();
  expect(() => parseMemorySession("mem:bad")).toThrow();
  expect(memoryId(session, { row: "99999999999999999999", action: "saveedit" }).length).toBeLessThanOrEqual(100);
});

function memories(): MemoryEvidence[] {
  return Array.from({ length: 22 }, (_, index) => ({ id: String(index + 1), guildId: "guild", subjectType: "user",
    subjectId: session.target, category: "preferences", key: String(index), content: `memory ${index}`, confidence: 1,
    salience: 1, pinned: false, suppressed: index >= 19, sourceEventId: null, lastObservedAt: new Date().toISOString() }));
}

test("all memories are reachable through pagination and forgotten entries remain available for restoration", () => {
  const items = memories();
  expect(pagedMemories(items, session)).toMatchObject({ page: 0, pages: 3, total: 19 });
  expect(pagedMemories(items, { ...session, page: 2 }).entries.map(item => item.id)).toEqual(["17", "18", "19"]);
  expect(pagedMemories(items, { ...session, page: 999 }).page).toBe(2);
  expect(pagedMemories(items, { ...session, filter: "h" })).toMatchObject({ page: 0, pages: 1, total: 3 });
  expect(pagedMemories(items, { ...session, filter: "x" }).total).toBe(22);
  expect(pagedMemories([], session)).toMatchObject({ pages: 1, total: 0, entries: [] });
});
