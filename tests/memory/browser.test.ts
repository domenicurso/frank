import { afterEach, expect, spyOn, test } from "bun:test";
import { Client, MessageFlags, User } from "discord.js";
import { client } from "@/client";
import * as identities from "@/memory/identity/store";
import * as store from "@/database/stateStore";
import { renderMemoryBrowser } from "@/memory/browser/panel";
import type { BrowserSession } from "@/memory/browser/session";

store.initializeFrankModels();
const session: BrowserSession = { owner: "123456789012345678", target: "123456789012345679",
  expires: 9999999999, page: 0, filter: "a", row: "", action: "list" };
afterEach(() => {
  spyOn(client.users, "fetch").mockRestore();
  spyOn(store, "listMemoryEvidence").mockRestore();
  spyOn(store, "getMemoryProfile").mockRestore();
  spyOn(identities, "getPerson").mockRestore();
});

function savedMemory(id: number, suppressed = false) {
  return store.FrankMemoryEvidenceRecord.build({ id, guildId: "guild", subjectType: "user", subjectId: session.target,
    content: `likes game ${id}`, category: "preferences", memoryKey: `game-${id}`, pinned: true, suppressed,
    confidence: 1, salience: 1, sourceEventId: "source", lastObservedAt: new Date() });
}

function mockUser() {
  const user = new class extends User {
    constructor() { super(new Client<true>({ intents: [] }), { id: session.target, username: "dom", discriminator: "0", avatar: null, global_name: null }); }
  }();
  spyOn(client.users, "fetch").mockResolvedValue(user);
}

test("the memory browser renders a private V2 layout with a person picker and actionable paginated entries", async () => {
  mockUser();
  const list = spyOn(store, "listMemoryEvidence").mockResolvedValue(Array.from({ length: 12 }, (_, i) => savedMemory(i + 1)));
  const panel = await renderMemoryBrowser("guild", session);
  const body = JSON.stringify(panel.components.map(component => component.toJSON()));
  expect(panel.flags).toBe(MessageFlags.IsComponentsV2);
  expect(panel).not.toHaveProperty("embeds");
  expect(body).toContain("Choose whose memory to inspect");
  expect(body).toContain("Page 1 of 2");
  expect(body).toContain("Inspect or edit a memory");
  expect(body).not.toContain("likes game 9");
  expect(list).toHaveBeenCalledWith("guild", "user", session.target);
});

test("forgotten memory details explain exclusion and provide restore, correct, and pin controls", async () => {
  mockUser();
  spyOn(store, "listMemoryEvidence").mockResolvedValue([savedMemory(42, true)]);
  const panel = await renderMemoryBrowser("guild", { ...session, row: "42" });
  const body = JSON.stringify(panel.components.map(component => component.toJSON()));
  expect(body).toContain("excluded from retrieval");
  expect(body).toContain('"label":"Restore"');
  expect(body).toContain('"label":"Correct"');
  expect(body).toContain('"label":"Unpin"');
});

test("empty profiles remain usable and rows outside the selected person cannot be inspected", async () => {
  mockUser();
  spyOn(store, "listMemoryEvidence").mockResolvedValue([]);
  spyOn(store, "getMemoryProfile").mockResolvedValue(null);
  spyOn(identities, "getPerson").mockResolvedValue(null);
  const panel = await renderMemoryBrowser("guild", session, { profile: true });
  expect(JSON.stringify(panel.components.map(component => component.toJSON()))).toContain("No profile yet");
  await expect(renderMemoryBrowser("guild", { ...session, row: "999" })).rejects.toThrow("selected person");
});


test("a profile exposes stable account names separately from remembered facts", async () => {
  mockUser();
  spyOn(store, "listMemoryEvidence").mockResolvedValue([]);
  spyOn(store, "getMemoryProfile").mockResolvedValue(null);
  spyOn(identities, "getPerson").mockResolvedValue({ id: session.target, username: "celts", displayName: "Mechanical",
    preferredName: "Daniyal", aliases: ["Dani"], blockedAliases: [], origins: {} });
  const panel = await renderMemoryBrowser("guild", session, { profile: true });
  const body = JSON.stringify(panel.components.map(component => component.toJSON()));
  expect(body).toContain("Preferred name:** Daniyal");
  expect(body).toContain("Also known as:** Dani");
  expect(body).toContain('"label":"Names"');
});
