import { expect, test } from "bun:test";
import { MessageFlags } from "discord.js";
import { executeDeferredCommand } from "@/runtime/deferredCommand";

test("slow command work starts after acknowledgement and completes through editReply", async () => {
  const steps: string[] = [];
  await executeDeferredCommand({
    deferReply: async (options) => { expect(options.flags).toBe(MessageFlags.Ephemeral); steps.push("deferred"); },
    editReply: async (options) => { expect(options.content).toBe("done"); steps.push("edited"); },
  }, async () => { steps.push("model work"); return { content: "done" }; });
  expect(steps).toEqual(["deferred", "model work", "edited"]);
});

test("an expired acknowledgement prevents command side effects", async () => {
  let executed = false;
  await expect(executeDeferredCommand({
    deferReply: async () => { throw new Error("Unknown interaction"); },
    editReply: async () => {},
  }, async () => { executed = true; return { content: "done" }; })).rejects.toThrow("Unknown interaction");
  expect(executed).toBe(false);
});

test("model failures propagate to command recovery without a success reply", async () => {
  let edited = false;
  await expect(executeDeferredCommand({ deferReply: async () => {},
    editReply: async () => { edited = true; },
  }, async () => { throw new Error("model timeout"); })).rejects.toThrow("model timeout");
  expect(edited).toBe(false);
});
