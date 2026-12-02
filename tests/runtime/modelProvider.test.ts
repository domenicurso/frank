import { afterEach, expect, spyOn, test } from "bun:test";
import { z } from "zod";
import { openrouter } from "@/runtime/modelProvider";

const requestSchema = z.object({
  model: z.string(),
  reasoning: z.object({ effort: z.literal("low") }),
  response_format: z.object({ type: z.literal("json_schema") }).optional(),
});

afterEach(() => {
  spyOn(globalThis, "fetch").mockRestore();
});

test("sends low reasoning effort for structured character and processor requests", async () => {
  const requests: z.infer<typeof requestSchema>[] = [];
  spyOn(globalThis, "fetch").mockImplementation(Object.assign(async (
    _input: Parameters<typeof fetch>[0], init?: Parameters<typeof fetch>[1],
  ): Promise<Response> => {
    if (typeof init?.body !== "string") {
      throw new Error("Expected a JSON request body");
    }
    requests.push(requestSchema.parse(JSON.parse(init.body)));
    return Response.json({
      id: "test-response",
      model: "~google/gemini-neon-latest",
      choices: [{
        index: 0,
        message: { role: "assistant", content: '{"ok":true}' },
        finish_reason: "stop",
      }],
      usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 },
    });
  }, { preconnect: globalThis.fetch.preconnect }));

  const models = [
    openrouter("~google/gemini-neon-latest", { structuredOutputs: { strict: true } }),
    openrouter("~google/gemini-neon-latest", {}),
    openrouter("~google/gemini-neon-latest"),
  ];
  for (const model of models) {
    await model.doGenerate({
      prompt: [{ role: "user", content: [{ type: "text", text: "Say OK" }] }],
      responseFormat: {
        type: "json",
        schema: { type: "object", properties: { ok: { type: "boolean" } } },
      },
    });
  }

  expect(requests).toHaveLength(3);
  expect(requests.every((request) => request.model === "~google/gemini-neon-latest")).toBe(true);
  expect(requests.every((request) => request.response_format?.type === "json_schema")).toBe(true);
});
