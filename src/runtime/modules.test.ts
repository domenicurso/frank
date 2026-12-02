import { afterEach, expect, spyOn, test } from "bun:test";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { Events } from "discord.js";
import { client } from "@/client";
import { loadedCommands, loadedEvents, loadCommandsFromDirectory, loadEventsFromDirectory } from "./modules";

let fixtureDirectory: string | undefined;
afterEach(async () => {
  client.commands.clear();
  for (const event of [Events.ClientReady, Events.MessageCreate, Events.MessageDelete,
    Events.MessageUpdate, Events.MessageReactionAdd, Events.TypingStart] as const) client.removeAllListeners(event);
  loadedCommands.length = 0;
  loadedEvents.length = 0;
  spyOn(console, "log").mockRestore();
  if (fixtureDirectory) await rm(fixtureDirectory, { recursive: true });
  fixtureDirectory = undefined;
});

test("production command and event modules all load through validated registration", async () => {
  await loadCommandsFromDirectory(path.join(import.meta.dir, "../commands"));
  await loadEventsFromDirectory(path.join(import.meta.dir, "../events"));
  expect([...client.commands.keys()].sort()).toEqual(["cooldown", "frank", "ignore", "initiative", "memory", "ping", "reload"]);
  expect(loadedEvents.sort()).toEqual(["AIController", "MessageDelete", "MessageUpdate", "ReactionAdd", "Ready", "TypingStart"]);
  expect(client.listenerCount(Events.MessageCreate)).toBe(1);
});

test("registered async event failures are logged without escaping EventEmitter", async () => {
  const logs = spyOn(console, "log").mockImplementation(() => {});
  fixtureDirectory = await mkdtemp(path.join(tmpdir(), "frank-event-boundary-"));
  await writeFile(path.join(fixtureDirectory, "event.ts"), `
    export const name = "FailingEvent";
    export const type = "messageCreate";
    export async function execute() { throw new Error("event failed"); }
  `);
  await loadEventsFromDirectory(fixtureDirectory);
  const handler = client.listeners(Events.MessageCreate)[0];
  expect(handler).toBeDefined();
  handler?.();
  await new Promise<void>((resolve) => setImmediate(resolve));
  expect(logs.mock.calls.flat().join("\n")).toContain("event failed");
});
