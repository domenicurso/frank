import { createOpenRouter } from "@openrouter/ai-sdk-provider";

export const FRANK_CHARACTER_MODEL =
  process.env.FRANK_CHARACTER_MODEL || "x-ai/grok-4.3";

export const FRANK_PROCESSOR_MODEL =
  process.env.FRANK_PROCESSOR_MODEL || "openai/gpt-5.4-mini";

export const openrouter = createOpenRouter({
  apiKey: process.env.OPENROUTER_API_KEY || "",
  // Neon requires reasoning; low is its fastest supported effort.
  extraBody: { reasoning: { effort: "low" } },
});
